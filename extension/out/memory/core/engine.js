"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MemoryEngine = void 0;
exports.formatMemoryOutput = formatMemoryOutput;
exports.safeStringifyData = safeStringifyData;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const node_child_process_1 = require("node:child_process");
const db_js_1 = require("./db.js");
const issuesRepository_js_1 = require("./repositories/issuesRepository.js");
const dependencyRepository_js_1 = require("./repositories/dependencyRepository.js");
const eventRepository_js_1 = require("./repositories/eventRepository.js");
const labelRepository_js_1 = require("./repositories/labelRepository.js");
const blockedCacheRepository_js_1 = require("./repositories/blockedCacheRepository.js");
const featurePhaseRepository_js_1 = require("./repositories/featurePhaseRepository.js");
const sessionRepository_js_1 = require("./repositories/sessionRepository.js");
const shared_js_1 = require("./repositories/shared.js");
const taskStateManager_js_1 = require("../../tasks/taskStateManager.js");
const taskDependencyEngine_js_1 = require("../../tasks/taskDependencyEngine.js");
const DEFAULT_EXPORT_PATH = '.cnogo/issues.jsonl';
function nowIso() {
    return new Date().toISOString();
}
function normalizeType(value) {
    if (!value || typeof value !== 'string')
        return undefined;
    const valid = ['epic', 'plan', 'task', 'subtask', 'bug', 'quick', 'background'];
    return valid.includes(value) ? value : undefined;
}
function normalizeStatus(value) {
    if (!value || typeof value !== 'string')
        return undefined;
    const valid = ['open', 'in_progress', 'closed'];
    return valid.includes(value) ? value : undefined;
}
function normalizeState(value) {
    if (!value || typeof value !== 'string')
        return undefined;
    const valid = ['open', 'in_progress', 'done_by_worker', 'verified', 'closed', 'ready_to_close'];
    return valid.includes(value) ? value : undefined;
}
class MemoryEngine {
    workspaceRoot;
    db;
    issuesRepo;
    dependencyRepo;
    eventRepo;
    labelRepo;
    blockedCacheRepo;
    phaseRepo;
    sessionRepo;
    stateManager = new taskStateManager_js_1.TaskStateManager();
    dependencyEngine = new taskDependencyEngine_js_1.TaskDependencyEngine();
    constructor(workspaceRoot) {
        this.workspaceRoot = workspaceRoot;
        this.db = new db_js_1.MemoryDb({ workspaceRoot });
        this.issuesRepo = new issuesRepository_js_1.IssuesRepository(this.db.connection);
        this.dependencyRepo = new dependencyRepository_js_1.DependencyRepository(this.db.connection);
        this.eventRepo = new eventRepository_js_1.EventRepository(this.db.connection);
        this.labelRepo = new labelRepository_js_1.LabelRepository(this.db.connection);
        this.blockedCacheRepo = new blockedCacheRepository_js_1.BlockedCacheRepository(this.db.connection);
        this.phaseRepo = new featurePhaseRepository_js_1.FeaturePhaseRepository(this.db.connection);
        this.sessionRepo = new sessionRepository_js_1.SessionRepository(this.db.connection);
        this.rebuildDerivedState();
    }
    health() {
        return { ...this.db.health() };
    }
    dispose() {
        this.db.close();
    }
    init() {
        this.rebuildDerivedState();
        return {
            ok: true,
            db: this.health(),
        };
    }
    create(input) {
        if (!input.title?.trim()) {
            throw new Error('title is required');
        }
        const tx = this.db.connection.transaction(() => {
            const id = this.generateIssueId(input.parentId);
            const issue = this.issuesRepo.create(id, {
                ...input,
                issueType: input.issueType ?? 'task',
            });
            const labels = input.labels ?? [];
            for (const label of labels) {
                this.labelRepo.add(id, label);
            }
            if (input.parentId) {
                if (!this.issuesRepo.exists(input.parentId)) {
                    throw new Error(`Parent issue not found: ${input.parentId}`);
                }
                this.dependencyRepo.add(id, input.parentId, 'parent-child');
            }
            if (input.feature && input.phase) {
                this.phaseRepo.set(input.feature, input.phase);
            }
            this.eventRepo.log(id, 'created', 'leader', {
                title: input.title,
                issueType: input.issueType ?? 'task',
            });
            return issue;
        });
        const created = tx();
        this.rebuildDerivedState();
        return this.toIssueView(created);
    }
    show(id) {
        const issue = this.issuesRepo.findById(id);
        if (!issue) {
            throw new Error(`Issue not found: ${id}`);
        }
        return this.toIssueView(issue);
    }
    list(input) {
        const rows = this.issuesRepo.list(input);
        return rows.map((row) => this.toIssueView(row));
    }
    update(input) {
        const existing = this.issuesRepo.findById(input.id);
        if (!existing) {
            throw new Error(`Issue not found: ${input.id}`);
        }
        if (input.state && input.state !== existing.state) {
            const role = (input.actor === 'worker' ? 'worker' : 'leader');
            const rule = this.stateManager.canActorTransition(role, existing.issue_type, existing.state, input.state);
            if (!rule.allowed) {
                throw new Error(rule.reason ?? 'Invalid state transition');
            }
        }
        const tx = this.db.connection.transaction(() => {
            const updated = this.issuesRepo.update(input);
            this.eventRepo.log(input.id, 'updated', input.actor ?? 'leader', {
                patch: {
                    title: input.title,
                    description: input.description,
                    priority: input.priority,
                    assignee: input.assignee,
                    ownerActor: input.ownerActor,
                    status: input.status,
                    state: input.state,
                    phase: input.phase,
                },
            });
            return updated;
        });
        const updated = tx();
        this.rebuildDerivedState();
        return this.toIssueView(updated);
    }
    claim(id, actor) {
        const tx = this.db.connection.transaction(() => {
            const issue = this.issuesRepo.findById(id);
            if (!issue)
                throw new Error(`Issue not found: ${id}`);
            if (issue.status === 'closed')
                throw new Error(`Issue ${id} is closed`);
            if (issue.state !== 'open')
                throw new Error(`Issue ${id} is not claimable from state ${issue.state}`);
            const rule = this.stateManager.canActorTransition('worker', issue.issue_type, issue.state, 'in_progress');
            if (!rule.allowed) {
                throw new Error(rule.reason ?? 'claim transition not allowed');
            }
            const updated = this.issuesRepo.update({
                id,
                state: 'in_progress',
                status: 'in_progress',
                assignee: actor,
                ownerActor: actor,
                actor,
            });
            this.eventRepo.log(id, 'claimed', actor, { from: issue.assignee, to: actor });
            return updated;
        });
        const updated = tx();
        this.rebuildDerivedState();
        return this.toIssueView(updated);
    }
    reportDone(id, actor) {
        const tx = this.db.connection.transaction(() => {
            const issue = this.issuesRepo.findById(id);
            if (!issue)
                throw new Error(`Issue not found: ${id}`);
            const rule = this.stateManager.canActorTransition('worker', issue.issue_type, issue.state, 'done_by_worker');
            if (!rule.allowed) {
                throw new Error(rule.reason ?? 'report-done transition not allowed');
            }
            const updated = this.issuesRepo.update({
                id,
                state: 'done_by_worker',
                status: 'in_progress',
                ownerActor: actor,
                actor,
            });
            this.eventRepo.log(id, 'reported_done', actor, { state: 'done_by_worker' });
            return updated;
        });
        const updated = tx();
        this.rebuildDerivedState();
        return this.toIssueView(updated);
    }
    close(id, reason, actor) {
        const tx = this.db.connection.transaction(() => {
            const issue = this.issuesRepo.findById(id);
            if (!issue)
                throw new Error(`Issue not found: ${id}`);
            if (issue.status === 'closed')
                return issue;
            if (issue.issue_type === 'plan' || issue.issue_type === 'epic') {
                if (issue.state === 'open') {
                    const readyRule = this.stateManager.canActorTransition('leader', issue.issue_type, issue.state, 'ready_to_close');
                    if (!readyRule.allowed)
                        throw new Error(readyRule.reason ?? 'Invalid transition');
                    this.issuesRepo.update({ id, state: 'ready_to_close', status: 'in_progress', actor });
                }
                const current = this.issuesRepo.findById(id);
                const closeRule = this.stateManager.canActorTransition('leader', issue.issue_type, current.state, 'closed');
                if (!closeRule.allowed) {
                    throw new Error(closeRule.reason ?? 'Invalid close transition');
                }
            }
            if (!(issue.issue_type === 'plan' || issue.issue_type === 'epic')) {
                const current = this.issuesRepo.findById(id);
                if (current.state === 'done_by_worker') {
                    const verifyRule = this.stateManager.canActorTransition('leader', current.issue_type, current.state, 'verified');
                    if (verifyRule.allowed) {
                        this.issuesRepo.update({ id, state: 'verified', status: 'in_progress', actor });
                    }
                }
            }
            const closed = this.issuesRepo.markClosed(id, reason);
            this.eventRepo.log(id, 'closed', actor, { reason });
            return closed;
        });
        const closed = tx();
        this.rebuildDerivedState();
        return this.toIssueView(closed);
    }
    release(id, actor) {
        const tx = this.db.connection.transaction(() => {
            const issue = this.issuesRepo.findById(id);
            if (!issue)
                throw new Error(`Issue not found: ${id}`);
            if (issue.state !== 'in_progress') {
                throw new Error(`Issue ${id} is not in progress`);
            }
            const rule = this.stateManager.canActorTransition('leader', issue.issue_type, issue.state, 'open');
            if (!rule.allowed) {
                throw new Error(rule.reason ?? 'release transition not allowed');
            }
            const updated = this.issuesRepo.update({
                id,
                state: 'open',
                status: 'open',
                assignee: '',
                actor,
            });
            this.eventRepo.log(id, 'released', actor, {});
            return updated;
        });
        const updated = tx();
        this.rebuildDerivedState();
        return this.toIssueView(updated);
    }
    history(id, limit) {
        if (!this.issuesRepo.exists(id)) {
            throw new Error(`Issue not found: ${id}`);
        }
        return this.eventRepo.list(id, limit).map((event) => ({
            id: event.id,
            eventType: event.event_type,
            actor: event.actor,
            data: (0, shared_js_1.parseJson)(event.data, {}),
            createdAt: event.created_at,
        }));
    }
    takeover(id, to, reason, actor) {
        if (!to.trim()) {
            throw new Error('target assignee is required');
        }
        const tx = this.db.connection.transaction(() => {
            const issue = this.issuesRepo.findById(id);
            if (!issue)
                throw new Error(`Issue not found: ${id}`);
            const metadata = (0, shared_js_1.parseJson)(issue.metadata, {});
            const takeoverCount = Number(metadata.takeovers ?? 0) + 1;
            const updated = this.issuesRepo.update({
                id,
                assignee: to,
                ownerActor: to,
                state: issue.state === 'open' ? 'in_progress' : issue.state,
                status: issue.status === 'open' ? 'in_progress' : issue.status,
                metadata: {
                    ...metadata,
                    takeovers: takeoverCount,
                    lastTakeoverAt: nowIso(),
                },
                actor,
            });
            this.eventRepo.log(id, 'takeover', actor, {
                from: issue.assignee,
                to,
                reason,
                takeovers: takeoverCount,
            });
            return updated;
        });
        const updated = tx();
        this.rebuildDerivedState();
        return this.toIssueView(updated);
    }
    ready(input = {}) {
        this.rebuildDerivedState();
        const blocked = new Set(this.blockedCacheRepo.list());
        const rows = this.issuesRepo.list({ ...input, status: 'open' });
        return rows.filter((row) => !blocked.has(row.id)).map((row) => this.toIssueView(row));
    }
    prime(input = {}) {
        const stats = this.stats(input.feature);
        const ready = this.ready({ feature: input.feature, limit: input.limit ?? 8 });
        const active = this.issuesRepo.list({ feature: input.feature, status: 'in_progress', limit: input.limit ?? 8 });
        const lines = [
            '# Memory Prime',
            '',
            `- Total: ${stats.total}`,
            `- Open: ${stats.open}`,
            `- In progress: ${stats.in_progress}`,
            `- Closed: ${stats.closed}`,
            `- Blocked: ${stats.blocked}`,
            `- Ready: ${stats.ready}`,
            '',
            '## Ready',
        ];
        if (ready.length === 0) {
            lines.push('- none');
        }
        else {
            for (const issue of ready.slice(0, input.limit ?? 8)) {
                lines.push(`- ${issue.id}: ${issue.title} (${issue.issueType})`);
            }
        }
        lines.push('', '## In Progress');
        if (active.length === 0) {
            lines.push('- none');
        }
        else {
            for (const issue of active.slice(0, input.limit ?? 8)) {
                lines.push(`- ${issue.id}: ${issue.title} [${issue.assignee || 'unassigned'}]`);
            }
        }
        return `${lines.join('\n')}\n`;
    }
    stats(feature) {
        this.rebuildDerivedState();
        const issues = this.issuesRepo.list({
            feature,
            limit: 10_000,
            includeClosed: true,
        });
        const issueIds = new Set(issues.map((issue) => issue.id));
        let open = 0;
        let inProgress = 0;
        let closed = 0;
        for (const issue of issues) {
            if (issue.status === 'open')
                open++;
            else if (issue.status === 'in_progress')
                inProgress++;
            else if (issue.status === 'closed')
                closed++;
        }
        const blockedIds = this.blockedCacheRepo.list().filter((id) => issueIds.has(id));
        const blockedSet = new Set(blockedIds);
        const ready = issues.filter((issue) => issue.status === 'open' && !blockedSet.has(issue.id)).length;
        const cyclesAll = this.dependencyEngine.findCycles();
        const cycles = feature
            ? cyclesAll.filter((cycle) => cycle.some((id) => issueIds.has(id))).length
            : cyclesAll.length;
        return {
            total: issues.length,
            open,
            in_progress: inProgress,
            closed,
            blocked: blockedIds.length,
            ready,
            cycles,
        };
    }
    stalled(input = {}) {
        const minutes = Math.max(1, input.minutes ?? 10);
        const cutoff = Date.now() - minutes * 60 * 1000;
        const rows = this.issuesRepo.list({
            feature: input.feature,
            status: 'in_progress',
            limit: input.limit ?? 100,
            includeClosed: false,
        });
        return rows
            .filter((row) => new Date(row.updated_at).getTime() <= cutoff)
            .map((row) => this.toIssueView(row));
    }
    checkpoint(feature) {
        const ready = this.ready({ feature, limit: 50 });
        const stalled = this.stalled({ feature, limit: 50, minutes: 10 });
        const inProgress = this.issuesRepo.list({ feature, status: 'in_progress', limit: 50 }).map((row) => this.toIssueView(row));
        return {
            generatedAt: nowIso(),
            feature: feature ?? '',
            stats: this.stats(feature),
            ready,
            inProgress,
            stalled,
        };
    }
    addDependency(input) {
        if (!this.issuesRepo.exists(input.issueId)) {
            throw new Error(`Issue not found: ${input.issueId}`);
        }
        if (!this.issuesRepo.exists(input.dependsOnId)) {
            throw new Error(`Dependency issue not found: ${input.dependsOnId}`);
        }
        this.rebuildDependencyEngine();
        const cycleCheck = this.dependencyEngine.addEdge({
            from: input.issueId,
            to: input.dependsOnId,
            type: input.depType ?? 'blocks',
        });
        if (!cycleCheck.ok) {
            throw new Error(cycleCheck.error ?? 'Dependency would create cycle');
        }
        const tx = this.db.connection.transaction(() => {
            this.dependencyRepo.add(input.issueId, input.dependsOnId, input.depType ?? 'blocks');
            this.eventRepo.log(input.issueId, 'dependency_added', 'leader', {
                dependsOnId: input.dependsOnId,
                depType: input.depType ?? 'blocks',
            });
        });
        tx();
        this.rebuildDerivedState();
        return {
            ok: true,
            issueId: input.issueId,
            dependsOnId: input.dependsOnId,
            depType: input.depType ?? 'blocks',
        };
    }
    graph(feature) {
        this.rebuildDerivedState();
        const issues = this.issuesRepo.list({ feature, limit: 1000, includeClosed: true });
        const issueIds = new Set(issues.map((issue) => issue.id));
        const deps = this.dependencyRepo
            .list()
            .filter((dep) => issueIds.has(dep.issue_id) && issueIds.has(dep.depends_on_id));
        const topologicalOrder = this.dependencyEngine.topologicalOrder().filter((id) => issueIds.has(id));
        return {
            nodes: issues.map((issue) => ({
                id: issue.id,
                title: issue.title,
                status: issue.status,
                state: issue.state,
            })),
            edges: deps,
            blocked: this.blockedCacheRepo.list().filter((id) => issueIds.has(id)),
            topologicalOrder,
        };
    }
    cycles(feature) {
        this.rebuildDerivedState();
        if (!feature) {
            return this.dependencyEngine.findCycles();
        }
        const cycles = this.dependencyEngine.findCycles();
        const featureIds = new Set(this.issuesRepo.list({ feature, limit: 2000 }).map((issue) => issue.id));
        return cycles.filter((cycle) => cycle.some((id) => featureIds.has(id)));
    }
    phaseGet(input) {
        const row = this.phaseRepo.get(input.feature);
        return {
            feature: input.feature,
            phase: row?.phase ?? 'discuss',
            updatedAt: row?.updated_at ?? '',
        };
    }
    phaseSet(input) {
        const row = this.phaseRepo.set(input.feature, input.phase);
        return {
            ok: true,
            feature: row.feature_slug,
            phase: row.phase,
            updatedAt: row.updated_at,
        };
    }
    exportJsonl(input = {}) {
        const outputPath = input.outputPath
            ? node_path_1.default.resolve(this.workspaceRoot, input.outputPath)
            : node_path_1.default.join(this.workspaceRoot, DEFAULT_EXPORT_PATH);
        const tempPath = `${outputPath}.${process.pid}.tmp`;
        const payload = this.collectExportRows();
        const text = payload.map((row) => JSON.stringify(row)).join('\n');
        node_fs_1.default.mkdirSync(node_path_1.default.dirname(outputPath), { recursive: true });
        node_fs_1.default.writeFileSync(tempPath, text.length > 0 ? `${text}\n` : '', 'utf-8');
        node_fs_1.default.renameSync(tempPath, outputPath);
        return {
            ok: true,
            outputPath,
            lines: payload.length,
        };
    }
    importJsonl(input = {}) {
        const inputPath = input.inputPath
            ? node_path_1.default.resolve(this.workspaceRoot, input.inputPath)
            : node_path_1.default.join(this.workspaceRoot, DEFAULT_EXPORT_PATH);
        if (!node_fs_1.default.existsSync(inputPath)) {
            throw new Error(`Import file not found: ${inputPath}`);
        }
        const content = node_fs_1.default.readFileSync(inputPath, 'utf-8');
        const lines = content
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter((line) => line.length > 0);
        let imported = 0;
        const tx = this.db.connection.transaction(() => {
            for (const line of lines) {
                const entry = JSON.parse(line);
                this.upsertImportedRow(entry.table, entry.row);
                imported++;
            }
        });
        tx();
        this.rebuildDerivedState();
        return {
            ok: true,
            inputPath,
            lines: lines.length,
            imported,
        };
    }
    sync(input = {}) {
        const exported = this.exportJsonl(input);
        const outputPath = String(exported.outputPath);
        const relativePath = node_path_1.default.relative(this.workspaceRoot, outputPath) || DEFAULT_EXPORT_PATH;
        const gitAdd = (0, node_child_process_1.spawnSync)('git', ['add', relativePath], {
            cwd: this.workspaceRoot,
            encoding: 'utf-8',
        });
        const gitExitCode = gitAdd.status ?? (gitAdd.error ? 1 : 0);
        if (gitExitCode !== 0) {
            const detail = gitAdd.stderr?.trim() || gitAdd.error?.message || `exit code ${gitExitCode}`;
            throw new Error(`git add failed for ${relativePath}: ${detail}`);
        }
        return {
            ...exported,
            git: {
                exitCode: gitExitCode,
                stdout: gitAdd.stdout?.trim() ?? '',
                stderr: gitAdd.stderr?.trim() ?? '',
                error: gitAdd.error?.message ?? '',
            },
        };
    }
    sessionSetup(input) {
        if (!input.runId.trim()) {
            throw new Error('runId is required');
        }
        if (!input.feature.trim()) {
            throw new Error('feature is required');
        }
        const tasks = (input.tasks.length > 0
            ? input.tasks
            : this.ready({ feature: input.feature, limit: 20 }).map((issue, index) => ({
                issueId: issue.id,
                branch: `task/${issue.id}`,
                worktreePath: node_path_1.default.join(this.workspaceRoot, '.cnogo', 'worktrees', input.runId, issue.id),
                mergeOrder: index,
            })))
            .map((task) => ({
            ...task,
            worktreePath: node_path_1.default.isAbsolute(task.worktreePath)
                ? task.worktreePath
                : node_path_1.default.resolve(this.workspaceRoot, task.worktreePath),
        }));
        if (this.isGitRepository()) {
            const setupResults = this.prepareSessionWorktrees(tasks, input.baseBranch ?? 'HEAD');
            const session = this.sessionRepo.create({
                ...input,
                tasks,
            });
            this.sessionRepo.logEvent(session.id, 'session_setup_git_assets', {
                baseBranch: input.baseBranch ?? 'HEAD',
                created: setupResults.filter((entry) => entry.branchCreated || entry.worktreeCreated).length,
                reused: setupResults.filter((entry) => !entry.branchCreated && !entry.worktreeCreated).length,
            });
            return this.toSessionStatusView(session);
        }
        const session = this.sessionRepo.create({
            ...input,
            tasks,
        });
        this.sessionRepo.logEvent(session.id, 'session_setup_no_git', {
            note: 'No git repository detected; worktrees and branches were not created.',
        });
        return this.toSessionStatusView(session);
    }
    sessionStatus(input) {
        const session = this.sessionRepo.getByRunId(input.runId);
        if (!session) {
            throw new Error(`Session not found: ${input.runId}`);
        }
        return this.toSessionStatusView(session);
    }
    sessionMerge(input) {
        const session = this.sessionRepo.getByRunId(input.runId);
        if (!session) {
            throw new Error(`Session not found: ${input.runId}`);
        }
        const items = this.sessionRepo.getItems(session.id);
        const pending = items.filter((item) => item.status === 'pending');
        if (pending.length === 0) {
            this.sessionRepo.updateStatus(session.id, 'merged', { mergedIndex: items.length - 1 });
            this.sessionRepo.logEvent(session.id, 'session_merge_noop', {});
            return {
                ok: true,
                runId: input.runId,
                merged: 0,
                status: 'merged',
            };
        }
        const isGitRepo = this.runGit(['rev-parse', '--is-inside-work-tree']).exitCode === 0;
        if (!isGitRepo) {
            let mergedCount = 0;
            for (const item of pending) {
                this.sessionRepo.updateItem(item.id, {
                    status: 'merged',
                    mergedAt: nowIso(),
                    resolvedTier: 1,
                });
                mergedCount++;
            }
            this.sessionRepo.updateStatus(session.id, 'merged', { mergedIndex: items.length - 1, resolvedTier: 1 });
            this.sessionRepo.logEvent(session.id, 'session_merge_no_git', { mergedCount });
            return {
                ok: true,
                runId: input.runId,
                merged: mergedCount,
                resolvedTier: 1,
                note: 'No git repository detected; marked as merged in session state only.',
            };
        }
        const currentBranch = this.runGit(['rev-parse', '--abbrev-ref', 'HEAD']);
        if (currentBranch.exitCode !== 0) {
            throw new Error(`Unable to determine current git branch: ${currentBranch.stderr}`);
        }
        if (session.target_branch !== 'HEAD' && currentBranch.stdout !== session.target_branch) {
            const checkout = this.runGit(['checkout', session.target_branch]);
            if (checkout.exitCode !== 0) {
                throw new Error(`Failed to checkout target branch ${session.target_branch}: ${checkout.stderr}`);
            }
            this.sessionRepo.logEvent(session.id, 'session_merge_checkout_target', {
                from: currentBranch.stdout,
                to: session.target_branch,
            });
        }
        let mergedCount = 0;
        let maxResolvedTier = 0;
        for (let i = 0; i < pending.length; i++) {
            const item = pending[i];
            const tier1 = this.runGit(['merge', '--no-ff', '--no-edit', item.branch]);
            if (tier1.exitCode === 0) {
                mergedCount++;
                maxResolvedTier = Math.max(maxResolvedTier, 1);
                this.sessionRepo.updateItem(item.id, {
                    status: 'merged',
                    mergedAt: nowIso(),
                    resolvedTier: 1,
                });
                this.sessionRepo.logEvent(session.id, 'session_merge_item', {
                    issueId: item.issue_id,
                    branch: item.branch,
                    tier: 1,
                });
                continue;
            }
            this.runGit(['merge', '--abort']);
            const tier2 = this.runGit(['merge', '--no-ff', '--no-edit', '-X', 'theirs', item.branch]);
            if (tier2.exitCode === 0) {
                mergedCount++;
                maxResolvedTier = Math.max(maxResolvedTier, 2);
                this.sessionRepo.updateItem(item.id, {
                    status: 'merged',
                    mergedAt: nowIso(),
                    resolvedTier: 2,
                });
                this.sessionRepo.logEvent(session.id, 'session_merge_item', {
                    issueId: item.issue_id,
                    branch: item.branch,
                    tier: 2,
                    stderr: tier1.stderr,
                });
                continue;
            }
            this.runGit(['merge', '--abort']);
            const conflictFiles = this.getGitConflictFiles();
            this.sessionRepo.updateItem(item.id, {
                status: 'conflict',
                conflictFiles,
                resolvedTier: 3,
            });
            const conflictIndex = item.merge_order;
            this.sessionRepo.updateStatus(session.id, 'conflict', {
                mergedIndex: Math.max(conflictIndex - 1, mergedCount - 1),
                conflictIndex,
                conflictFiles,
                resolvedTier: 3,
            });
            this.sessionRepo.logEvent(session.id, 'session_merge_conflict', {
                issueId: item.issue_id,
                branch: item.branch,
                conflictIndex,
                conflictFiles,
                tier1: { exitCode: tier1.exitCode, stderr: tier1.stderr },
                tier2: { exitCode: tier2.exitCode, stderr: tier2.stderr },
            });
            return {
                ok: false,
                runId: input.runId,
                merged: mergedCount,
                conflictIndex,
                conflictFiles,
                resolvedTier: 3,
                error: `Merge conflict at ${item.branch}`,
            };
        }
        this.sessionRepo.updateStatus(session.id, 'merged', {
            mergedIndex: session.merged_index + mergedCount,
            resolvedTier: maxResolvedTier,
        });
        this.sessionRepo.logEvent(session.id, 'session_merge_complete', { mergedCount });
        return {
            ok: true,
            runId: input.runId,
            merged: mergedCount,
            resolvedTier: maxResolvedTier,
            status: 'merged',
        };
    }
    sessionCleanup(input) {
        const session = this.sessionRepo.getByRunId(input.runId);
        if (!session) {
            throw new Error(`Session not found: ${input.runId}`);
        }
        const items = this.sessionRepo.getItems(session.id);
        const worktreeResults = [];
        const branchResults = [];
        for (const item of items) {
            if (item.worktree_path && node_fs_1.default.existsSync(item.worktree_path)) {
                const removeResult = this.runGit(['worktree', 'remove', '--force', item.worktree_path]);
                worktreeResults.push({
                    path: item.worktree_path,
                    removed: removeResult.exitCode === 0,
                    stderr: removeResult.stderr,
                });
            }
            if (input.deleteBranches) {
                const branchResult = this.runGit(['branch', '-D', item.branch]);
                branchResults.push({
                    branch: item.branch,
                    deleted: branchResult.exitCode === 0,
                    stderr: branchResult.stderr,
                });
            }
        }
        this.sessionRepo.updateStatus(session.id, 'cleaned', {
            cleanedAt: nowIso(),
        });
        this.sessionRepo.logEvent(session.id, 'session_cleanup', {
            deleteBranches: !!input.deleteBranches,
            worktrees: worktreeResults.length,
            branches: branchResults.length,
        });
        return {
            ok: true,
            runId: input.runId,
            worktrees: worktreeResults,
            branches: branchResults,
        };
    }
    sessionReconcile() {
        const activeSessions = this.sessionRepo.getActiveSessions();
        const repaired = [];
        for (const session of activeSessions) {
            const items = this.sessionRepo.getItems(session.id);
            const allMerged = items.length > 0 && items.every((item) => item.status === 'merged');
            if (allMerged && session.status !== 'merged') {
                this.sessionRepo.updateStatus(session.id, 'merged', {
                    mergedIndex: Math.max(...items.map((item) => item.merge_order)),
                    resolvedTier: Math.max(1, ...items.map((item) => item.resolved_tier)),
                });
                this.sessionRepo.logEvent(session.id, 'session_reconciled', { from: session.status, to: 'merged' });
                repaired.push({
                    runId: session.run_id,
                    from: session.status,
                    to: 'merged',
                    reason: 'all items merged',
                });
            }
        }
        return {
            ok: true,
            activeSessions: activeSessions.length,
            repaired,
        };
    }
    toIssueView(issue) {
        const deps = this.dependencyRepo.listForIssue(issue.id).map((dep) => ({
            issueId: dep.issue_id,
            dependsOnId: dep.depends_on_id,
            depType: dep.dep_type,
        }));
        const blocksIssues = this.dependencyRepo
            .listBlockedBy(issue.id)
            .filter((dep) => dep.dep_type === 'blocks' || dep.dep_type === 'parent-child')
            .map((dep) => dep.issue_id);
        return {
            id: issue.id,
            title: issue.title,
            description: issue.description,
            issueType: issue.issue_type,
            status: issue.status,
            state: issue.state,
            priority: issue.priority,
            feature: issue.feature_slug,
            planNumber: issue.plan_number,
            phase: issue.phase,
            assignee: issue.assignee,
            ownerActor: issue.owner_actor,
            closeReason: issue.close_reason,
            metadata: (0, shared_js_1.parseJson)(issue.metadata, {}),
            createdAt: issue.created_at,
            updatedAt: issue.updated_at,
            closedAt: issue.closed_at,
            labels: this.labelRepo.list(issue.id),
            deps,
            blocksIssues,
        };
    }
    rebuildDerivedState() {
        this.rebuildDependencyEngine();
        const blocked = [];
        const graph = this.graphSnapshot();
        for (const issueId of graph.nodes.keys()) {
            if (this.dependencyEngine.isBlocked(issueId)) {
                blocked.push(issueId);
            }
        }
        this.blockedCacheRepo.replace(blocked);
    }
    graphSnapshot() {
        const nodes = new Map();
        const allIssues = this.issuesRepo.list({ includeClosed: true, limit: 10_000 });
        for (const issue of allIssues) {
            nodes.set(issue.id, {
                id: issue.id,
                status: issue.status,
            });
        }
        const edges = this.dependencyRepo.list().map((dep) => ({
            from: dep.issue_id,
            to: dep.depends_on_id,
            type: dep.dep_type,
        }));
        return { nodes, edges };
    }
    rebuildDependencyEngine() {
        const snapshot = this.graphSnapshot();
        this.dependencyEngine.load([...snapshot.nodes.values()], snapshot.edges);
    }
    generateIssueId(parentId) {
        if (parentId) {
            const childNumber = this.issuesRepo.incrementChildCounter(parentId);
            return `${parentId}.${childNumber}`;
        }
        for (let attempts = 0; attempts < 10; attempts++) {
            const id = `cn-${Date.now().toString(36)}${Math.floor(Math.random() * 1_679_616).toString(36)}`;
            if (!this.issuesRepo.exists(id)) {
                return id;
            }
        }
        throw new Error('Could not generate unique issue id');
    }
    collectExportRows() {
        const rows = [];
        for (const issue of this.issuesRepo.listAll()) {
            rows.push({ table: 'issues', row: issue });
        }
        for (const dep of this.dependencyRepo.list()) {
            rows.push({ table: 'dependencies', row: dep });
        }
        for (const event of this.eventRepo.listAll()) {
            rows.push({ table: 'events', row: event });
        }
        for (const label of this.labelRepo.listAll()) {
            rows.push({ table: 'labels', row: label });
        }
        const phases = this.db.connection.prepare('SELECT * FROM feature_phases ORDER BY feature_slug ASC').all();
        for (const row of phases) {
            rows.push({ table: 'feature_phases', row });
        }
        const sessions = this.db.connection.prepare('SELECT * FROM worktree_sessions ORDER BY created_at ASC').all();
        for (const row of sessions) {
            rows.push({ table: 'worktree_sessions', row });
        }
        const items = this.db.connection.prepare('SELECT * FROM worktree_items ORDER BY session_id ASC, merge_order ASC').all();
        for (const row of items) {
            rows.push({ table: 'worktree_items', row });
        }
        const worktreeEvents = this.db.connection.prepare('SELECT * FROM worktree_events ORDER BY id ASC').all();
        for (const row of worktreeEvents) {
            rows.push({ table: 'worktree_events', row });
        }
        return rows;
    }
    upsertImportedRow(table, row) {
        switch (table) {
            case 'issues':
                this.db.connection
                    .prepare(`
            INSERT INTO issues(
              id, content_hash, title, description, status, state, issue_type, priority,
              assignee, owner_actor, feature_slug, plan_number, phase, close_reason,
              metadata, created_at, updated_at, closed_at
            ) VALUES(
              @id, @content_hash, @title, @description, @status, @state, @issue_type, @priority,
              @assignee, @owner_actor, @feature_slug, @plan_number, @phase, @close_reason,
              @metadata, @created_at, @updated_at, @closed_at
            )
            ON CONFLICT(id) DO UPDATE SET
              content_hash = excluded.content_hash,
              title = excluded.title,
              description = excluded.description,
              status = excluded.status,
              state = excluded.state,
              issue_type = excluded.issue_type,
              priority = excluded.priority,
              assignee = excluded.assignee,
              owner_actor = excluded.owner_actor,
              feature_slug = excluded.feature_slug,
              plan_number = excluded.plan_number,
              phase = excluded.phase,
              close_reason = excluded.close_reason,
              metadata = excluded.metadata,
              created_at = excluded.created_at,
              updated_at = excluded.updated_at,
              closed_at = excluded.closed_at
          `)
                    .run(row);
                break;
            case 'dependencies':
                this.db.connection
                    .prepare(`
            INSERT INTO dependencies(issue_id, depends_on_id, dep_type, created_at)
            VALUES(@issue_id, @depends_on_id, @dep_type, @created_at)
            ON CONFLICT(issue_id, depends_on_id) DO UPDATE SET
              dep_type = excluded.dep_type,
              created_at = excluded.created_at
          `)
                    .run(row);
                break;
            case 'events':
                this.db.connection
                    .prepare(`
            INSERT OR IGNORE INTO events(id, issue_id, event_type, actor, data, created_at)
            VALUES(@id, @issue_id, @event_type, @actor, @data, @created_at)
          `)
                    .run(row);
                break;
            case 'labels':
                this.db.connection
                    .prepare(`
            INSERT INTO labels(issue_id, label)
            VALUES(@issue_id, @label)
            ON CONFLICT(issue_id, label) DO NOTHING
          `)
                    .run(row);
                break;
            case 'feature_phases':
                this.db.connection
                    .prepare(`
            INSERT INTO feature_phases(feature_slug, phase, updated_at)
            VALUES(@feature_slug, @phase, @updated_at)
            ON CONFLICT(feature_slug) DO UPDATE SET
              phase = excluded.phase,
              updated_at = excluded.updated_at
          `)
                    .run(row);
                break;
            case 'worktree_sessions':
                this.db.connection
                    .prepare(`
            INSERT INTO worktree_sessions(
              id, run_id, feature_slug, base_branch, target_branch,
              merge_order, status, created_at, updated_at,
              merged_index, conflict_index, conflict_files, resolved_tier, cleaned_at
            ) VALUES(
              @id, @run_id, @feature_slug, @base_branch, @target_branch,
              @merge_order, @status, @created_at, @updated_at,
              @merged_index, @conflict_index, @conflict_files, @resolved_tier, @cleaned_at
            )
            ON CONFLICT(run_id) DO UPDATE SET
              feature_slug = excluded.feature_slug,
              base_branch = excluded.base_branch,
              target_branch = excluded.target_branch,
              merge_order = excluded.merge_order,
              status = excluded.status,
              created_at = excluded.created_at,
              updated_at = excluded.updated_at,
              merged_index = excluded.merged_index,
              conflict_index = excluded.conflict_index,
              conflict_files = excluded.conflict_files,
              resolved_tier = excluded.resolved_tier,
              cleaned_at = excluded.cleaned_at
          `)
                    .run(row);
                break;
            case 'worktree_items':
                this.db.connection
                    .prepare(`
            INSERT INTO worktree_items(
              id, session_id, issue_id, branch, worktree_path, merge_order,
              status, merged_at, conflict_files, resolved_tier, created_at, updated_at
            ) VALUES(
              @id, @session_id, @issue_id, @branch, @worktree_path, @merge_order,
              @status, @merged_at, @conflict_files, @resolved_tier, @created_at, @updated_at
            )
            ON CONFLICT(session_id, issue_id) DO UPDATE SET
              branch = excluded.branch,
              worktree_path = excluded.worktree_path,
              merge_order = excluded.merge_order,
              status = excluded.status,
              merged_at = excluded.merged_at,
              conflict_files = excluded.conflict_files,
              resolved_tier = excluded.resolved_tier,
              created_at = excluded.created_at,
              updated_at = excluded.updated_at
          `)
                    .run(row);
                break;
            case 'worktree_events':
                this.db.connection
                    .prepare(`
            INSERT OR IGNORE INTO worktree_events(id, session_id, event_type, data, created_at)
            VALUES(@id, @session_id, @event_type, @data, @created_at)
          `)
                    .run(row);
                break;
            default:
                break;
        }
    }
    runGit(args) {
        const result = (0, node_child_process_1.spawnSync)('git', args, {
            cwd: this.workspaceRoot,
            encoding: 'utf-8',
        });
        return {
            exitCode: result.status ?? (result.error ? 1 : 0),
            stdout: result.stdout?.trim() ?? '',
            stderr: result.stderr?.trim() ?? (result.error?.message ?? ''),
        };
    }
    getGitConflictFiles() {
        const result = this.runGit(['diff', '--name-only', '--diff-filter=U']);
        if (result.exitCode !== 0) {
            return [];
        }
        return result.stdout
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter((line) => line.length > 0);
    }
    isGitRepository() {
        return this.runGit(['rev-parse', '--is-inside-work-tree']).exitCode === 0;
    }
    listKnownWorktrees() {
        const result = this.runGit(['worktree', 'list', '--porcelain']);
        if (result.exitCode !== 0) {
            return new Set();
        }
        const paths = new Set();
        for (const line of result.stdout.split(/\r?\n/)) {
            if (!line.startsWith('worktree '))
                continue;
            const worktreePath = line.slice('worktree '.length).trim();
            if (!worktreePath)
                continue;
            paths.add(node_path_1.default.resolve(worktreePath));
        }
        return paths;
    }
    prepareSessionWorktrees(tasks, baseBranch) {
        const knownWorktrees = this.listKnownWorktrees();
        const results = [];
        for (const task of tasks) {
            const branchRef = `refs/heads/${task.branch}`;
            const branchExists = this.runGit(['show-ref', '--verify', branchRef]).exitCode === 0;
            let branchCreated = false;
            if (!branchExists) {
                const createBranch = this.runGit(['branch', task.branch, baseBranch]);
                if (createBranch.exitCode !== 0) {
                    throw new Error(`Failed to create branch ${task.branch} from ${baseBranch}: ${createBranch.stderr}`);
                }
                branchCreated = true;
            }
            const worktreePath = node_path_1.default.resolve(task.worktreePath);
            let worktreeCreated = false;
            if (!knownWorktrees.has(worktreePath)) {
                if (node_fs_1.default.existsSync(worktreePath)) {
                    throw new Error(`Worktree path already exists and is not registered: ${worktreePath}`);
                }
                node_fs_1.default.mkdirSync(node_path_1.default.dirname(worktreePath), { recursive: true });
                const addWorktree = this.runGit(['worktree', 'add', worktreePath, task.branch]);
                if (addWorktree.exitCode !== 0) {
                    throw new Error(`Failed to create worktree ${worktreePath}: ${addWorktree.stderr}`);
                }
                knownWorktrees.add(worktreePath);
                worktreeCreated = true;
            }
            results.push({
                issueId: task.issueId,
                branch: task.branch,
                worktreePath,
                branchCreated,
                worktreeCreated,
            });
        }
        return results;
    }
    toSessionStatusView(session) {
        const items = this.sessionRepo.getItems(session.id);
        const events = this.sessionRepo.listEvents(session.id);
        return {
            session: {
                id: session.id,
                runId: session.run_id,
                feature: session.feature_slug,
                baseBranch: session.base_branch,
                targetBranch: session.target_branch,
                status: session.status,
                mergeOrder: (0, shared_js_1.parseJson)(session.merge_order, []),
                mergedIndex: session.merged_index,
                conflictIndex: session.conflict_index,
                conflictFiles: (0, shared_js_1.parseJson)(session.conflict_files, []),
                resolvedTier: session.resolved_tier,
                createdAt: session.created_at,
                updatedAt: session.updated_at,
                cleanedAt: session.cleaned_at,
            },
            items: items.map((item) => this.toSessionItem(item)),
            events: events.map((event) => ({
                id: event.id,
                eventType: event.event_type,
                data: (0, shared_js_1.parseJson)(event.data, {}),
                createdAt: event.created_at,
            })),
        };
    }
    toSessionItem(item) {
        return {
            id: item.id,
            issueId: item.issue_id,
            branch: item.branch,
            worktreePath: item.worktree_path,
            mergeOrder: item.merge_order,
            status: item.status,
            mergedAt: item.merged_at,
            conflictFiles: (0, shared_js_1.parseJson)(item.conflict_files, []),
            resolvedTier: item.resolved_tier,
        };
    }
}
exports.MemoryEngine = MemoryEngine;
function formatMemoryOutput(data, asJson) {
    if (asJson) {
        return `${JSON.stringify(data, null, 2)}\n`;
    }
    if (typeof data === 'string') {
        return data.endsWith('\n') ? data : `${data}\n`;
    }
    if (Array.isArray(data) || typeof data === 'object') {
        return `${JSON.stringify(data, null, 2)}\n`;
    }
    return `${String(data)}\n`;
}
function safeStringifyData(value) {
    if (typeof value === 'string') {
        return value;
    }
    return (0, shared_js_1.stringifyJson)(value);
}
//# sourceMappingURL=engine.js.map
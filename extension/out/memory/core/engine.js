"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MemoryEngine = void 0;
exports.formatMemoryOutput = formatMemoryOutput;
exports.safeStringifyData = safeStringifyData;
const db_js_1 = require("./db.js");
const issuesRepository_js_1 = require("./repositories/issuesRepository.js");
const dependencyRepository_js_1 = require("./repositories/dependencyRepository.js");
const eventRepository_js_1 = require("./repositories/eventRepository.js");
const labelRepository_js_1 = require("./repositories/labelRepository.js");
const blockedCacheRepository_js_1 = require("./repositories/blockedCacheRepository.js");
const featurePhaseRepository_js_1 = require("./repositories/featurePhaseRepository.js");
const sessionRepository_js_1 = require("./repositories/sessionRepository.js");
const orchestratorRepository_js_1 = require("./repositories/orchestratorRepository.js");
const checkpointRepository_js_1 = require("./repositories/checkpointRepository.js");
const agentMessageRepository_js_1 = require("./repositories/agentMessageRepository.js");
const shared_js_1 = require("./repositories/shared.js");
const taskStateManager_js_1 = require("../../tasks/taskStateManager.js");
const taskDependencyEngine_js_1 = require("../../tasks/taskDependencyEngine.js");
const sessionService_js_1 = require("./sessionService.js");
const syncService_js_1 = require("./syncService.js");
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
    orchestratorRepo;
    agentMessageRepo;
    checkpointRepo;
    stateManager = new taskStateManager_js_1.TaskStateManager();
    dependencyEngine = new taskDependencyEngine_js_1.TaskDependencyEngine();
    sessionService;
    syncService;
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
        this.orchestratorRepo = new orchestratorRepository_js_1.OrchestratorRepository(this.db.connection);
        this.agentMessageRepo = new agentMessageRepository_js_1.AgentMessageRepository(this.db.connection);
        this.checkpointRepo = new checkpointRepository_js_1.CheckpointRepository(this.db.connection);
        this.sessionService = new sessionService_js_1.SessionService(workspaceRoot, this.sessionRepo, this.issuesRepo, this.eventRepo, (input) => this.ready(input));
        this.syncService = new syncService_js_1.SyncService(workspaceRoot, this.db.connection, this.issuesRepo, this.dependencyRepo, this.eventRepo, this.labelRepo, () => this.rebuildDerivedState());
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
            const updated = this.issuesRepo.claimOpen(id, actor);
            if (!updated) {
                const latest = this.issuesRepo.findById(id);
                if (!latest) {
                    throw new Error(`Issue not found: ${id}`);
                }
                if (latest.status === 'closed') {
                    throw new Error(`Issue ${id} is closed`);
                }
                throw new Error(`Issue ${id} is not claimable from state ${latest.state}`);
            }
            this.eventRepo.log(id, 'claimed', actor, { from: issue.assignee, to: actor });
            return updated;
        });
        const updated = tx();
        this.rebuildDerivedState();
        this.recordTransitionCheckpoint('claim', {
            feature: updated.feature_slug,
            command: 'claim',
            payload: {
                issueId: updated.id,
                actor,
                state: updated.state,
                status: updated.status,
            },
        });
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
        this.recordTransitionCheckpoint('report-done', {
            feature: updated.feature_slug,
            command: 'report-done',
            payload: {
                issueId: updated.id,
                actor,
                state: updated.state,
                status: updated.status,
            },
        });
        return this.toIssueView(updated);
    }
    close(id, reason, actor) {
        const tx = this.db.connection.transaction(() => {
            const issue = this.issuesRepo.findById(id);
            if (!issue)
                throw new Error(`Issue not found: ${id}`);
            if (issue.status === 'closed')
                return issue;
            if (this.isWorkerActor(actor)) {
                throw new Error('Only leader actors can close issues');
            }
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
                const verified = this.issuesRepo.findById(id);
                if (verified.state !== 'verified') {
                    throw new Error(`Task ${id} must be verified by a leader before close (state=${verified.state})`);
                }
            }
            const closed = this.issuesRepo.markClosed(id, reason);
            this.eventRepo.log(id, 'closed', actor, { reason });
            return closed;
        });
        const closed = tx();
        this.rebuildDerivedState();
        this.recordTransitionCheckpoint('close', {
            feature: closed.feature_slug,
            command: 'close',
            payload: {
                issueId: closed.id,
                actor,
                reason,
                state: closed.state,
                status: closed.status,
            },
        });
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
    checkpointStore(input) {
        const row = this.checkpointRepo.create({
            runId: input.runId,
            feature: input.feature,
            command: input.command,
            step: input.step,
            type: input.type ?? 'manual',
            payload: input.payload ?? {},
        });
        return this.toCheckpointView(row);
    }
    checkpointLatest(input = {}) {
        const row = this.checkpointRepo.latest(input);
        if (!row)
            return null;
        return this.toCheckpointView(row);
    }
    resumeBootstrap(input = {}) {
        const requestedRunId = input.runId?.trim() ?? '';
        let feature = input.feature?.trim() ?? '';
        const limit = Math.max(1, Math.min(input.limit ?? 8, 50));
        let activeRun = null;
        if (requestedRunId) {
            activeRun = this.runGet(requestedRunId);
        }
        else {
            activeRun = this.runActive(feature || undefined, 'team') ?? this.runActive(feature || undefined, 'solo');
        }
        const runId = requestedRunId || activeRun?.id || '';
        if (!feature && activeRun?.feature) {
            feature = activeRun.feature;
        }
        const reconciled = this.sessionReconcile({ runId: runId || undefined, feature: feature || undefined });
        const checkpoint = this.checkpointLatest({ runId: runId || undefined, feature: feature || undefined });
        if (!feature && checkpoint?.feature) {
            feature = checkpoint.feature;
        }
        const phaseInfo = feature ? this.phaseGet({ feature }) : null;
        const phase = phaseInfo && typeof phaseInfo.phase === 'string' ? phaseInfo.phase : '';
        const stats = this.stats(feature || undefined);
        const ready = this.ready({ feature: feature || undefined, limit });
        const prime = this.prime({ feature: feature || undefined, limit });
        const recentCheckpoints = this.checkpointRepo
            .listRecent(5, { runId: runId || undefined, feature: feature || undefined })
            .map((row) => this.toCheckpointView(row));
        const nextCommand = this.suggestResumeCommand({
            run: activeRun,
            feature,
            phase,
        });
        const bootstrap = {
            recoveredAt: nowIso(),
            runId,
            feature,
            phase,
            activeRun,
            checkpoint,
            recentCheckpoints,
            reconciled,
            stats,
            ready,
            prime,
            nextCommand,
        };
        this.recordTransitionCheckpoint('resume-bootstrap', {
            runId,
            feature,
            command: 'resume-bootstrap',
            type: 'resume',
            payload: {
                nextCommand,
                ready: ready.length,
                open: stats.open,
                inProgress: stats.in_progress,
            },
        });
        return bootstrap;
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
    removeDependency(input) {
        if (!this.issuesRepo.exists(input.issueId)) {
            throw new Error(`Issue not found: ${input.issueId}`);
        }
        if (!this.issuesRepo.exists(input.dependsOnId)) {
            throw new Error(`Dependency issue not found: ${input.dependsOnId}`);
        }
        const tx = this.db.connection.transaction(() => {
            this.dependencyRepo.remove(input.issueId, input.dependsOnId);
            this.eventRepo.log(input.issueId, 'dependency_removed', 'leader', {
                dependsOnId: input.dependsOnId,
            });
        });
        tx();
        this.rebuildDerivedState();
        return {
            ok: true,
            issueId: input.issueId,
            dependsOnId: input.dependsOnId,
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
        this.recordTransitionCheckpoint('phase-set', {
            feature: row.feature_slug,
            command: 'phase-set',
            payload: {
                feature: row.feature_slug,
                phase: row.phase,
            },
        });
        return {
            ok: true,
            feature: row.feature_slug,
            phase: row.phase,
            updatedAt: row.updated_at,
        };
    }
    exportJsonl(input = {}) {
        return this.syncService.exportJsonl(input);
    }
    importJsonl(input = {}) {
        return this.syncService.importJsonl(input);
    }
    sync(input = {}) {
        return this.syncService.sync(input);
    }
    sessionSetup(input) {
        const view = this.sessionService.sessionSetup(input);
        this.recordTransitionCheckpoint('session-setup', {
            runId: input.runId,
            feature: input.feature,
            command: 'session-setup',
            payload: {
                runId: input.runId,
                feature: input.feature,
                status: view.session.status,
                baseBranch: view.session.baseBranch,
                baseCommit: view.session.baseCommit,
                targetBranch: view.session.targetBranch,
                items: view.items.length,
                tasks: view.items.map((item) => ({
                    issueId: item.issueId,
                    branch: item.branch,
                    mergeOrder: item.mergeOrder,
                    status: item.status,
                })),
            },
        });
        return view;
    }
    sessionStatus(input) {
        return this.sessionService.sessionStatus(input);
    }
    sessionMerge(input) {
        const result = this.sessionService.sessionMerge(input);
        const session = this.sessionRepo.getByRunId(input.runId);
        const tasks = session ? this.sessionRepo.getItems(session.id) : [];
        this.recordTransitionCheckpoint('session-merge', {
            runId: input.runId,
            feature: session?.feature_slug,
            command: 'session-merge',
            payload: {
                runId: input.runId,
                ok: result.ok !== false,
                status: session?.status ?? '',
                targetBranch: session?.target_branch ?? '',
                mergedIndex: session?.merged_index ?? -1,
                conflictIndex: session?.conflict_index ?? -1,
                tasks: tasks.map((item) => ({
                    issueId: item.issue_id,
                    branch: item.branch,
                    mergeOrder: item.merge_order,
                    status: item.status,
                    resolvedTier: item.resolved_tier,
                })),
            },
        });
        return result;
    }
    sessionCleanup(input) {
        const result = this.sessionService.sessionCleanup(input);
        const session = this.sessionRepo.getByRunId(input.runId);
        const tasks = session ? this.sessionRepo.getItems(session.id) : [];
        this.recordTransitionCheckpoint('session-cleanup', {
            runId: input.runId,
            feature: session?.feature_slug,
            command: 'session-cleanup',
            payload: {
                runId: input.runId,
                status: session?.status ?? 'cleaned',
                deleteBranches: input.deleteBranches ?? false,
                targetBranch: session?.target_branch ?? '',
                tasks: tasks.map((item) => ({
                    issueId: item.issue_id,
                    branch: item.branch,
                    mergeOrder: item.merge_order,
                    status: item.status,
                    resolvedTier: item.resolved_tier,
                })),
            },
        });
        return result;
    }
    sessionReconcile(input = {}) {
        const result = this.sessionService.sessionReconcile(input);
        const missingRuns = Array.isArray(result.missingRuns)
            ? (result.missingRuns ?? []).filter((runId) => typeof runId === 'string' && runId.trim().length > 0)
            : [];
        if (missingRuns.length === 0 && !input.runId?.trim()) {
            const checkpointCandidates = this.checkpointRepo.listRecent(25, {
                feature: input.feature?.trim() || undefined,
            });
            for (const row of checkpointCandidates) {
                const runId = row.run_id.trim();
                if (!runId)
                    continue;
                if (this.sessionRepo.getByRunId(runId))
                    continue;
                if (!missingRuns.includes(runId)) {
                    missingRuns.push(runId);
                }
            }
        }
        const checkpointFallback = this.reconcileMissingRunsFromCheckpoints(missingRuns);
        this.recordTransitionCheckpoint('session-reconcile', {
            command: 'session-reconcile',
            payload: {
                ...result,
                checkpointFallback,
            },
        });
        return {
            ...result,
            checkpointFallback,
        };
    }
    runStart(input) {
        const run = this.orchestratorRepo.startRun({
            runId: input.runId,
            feature: input.feature?.trim() ?? '',
            mode: input.mode ?? 'team',
            command: input.command ?? '',
            metadata: input.metadata ?? {},
        });
        this.recordTransitionCheckpoint('run-start', {
            runId: run.id,
            feature: run.feature_slug,
            command: 'run-start',
            payload: {
                runId: run.id,
                feature: run.feature_slug,
                mode: run.mode,
                status: run.status,
                command: run.command,
            },
        });
        return this.toRunView(run);
    }
    runActive(feature, mode) {
        const row = this.orchestratorRepo.getActiveRun(feature, mode);
        return row ? this.toRunView(row) : null;
    }
    runList(input = {}) {
        return this.orchestratorRepo.listRuns(input).map((row) => this.toRunView(row));
    }
    runGet(runId) {
        const row = this.orchestratorRepo.getRun(runId);
        if (!row) {
            throw new Error(`Run not found: ${runId}`);
        }
        return this.toRunView(row);
    }
    runComplete(input) {
        const row = this.orchestratorRepo.completeRun({
            runId: input.runId,
            status: input.status ?? 'completed',
            metadata: input.metadata,
        });
        this.recordTransitionCheckpoint('run-complete', {
            runId: row.id,
            feature: row.feature_slug,
            command: 'run-complete',
            payload: {
                runId: row.id,
                status: row.status,
            },
        });
        return this.toRunView(row);
    }
    agentSessionStart(input) {
        const row = this.orchestratorRepo.startAgentSession(input);
        return this.toAgentSessionView(row);
    }
    agentSessionUpdate(input) {
        const row = this.orchestratorRepo.updateAgentSession(input);
        return this.toAgentSessionView(row);
    }
    agentSessionComplete(input) {
        const row = this.orchestratorRepo.completeAgentSession(input);
        return this.toAgentSessionView(row);
    }
    agentMessageSend(input) {
        if (!this.orchestratorRepo.getRun(input.runId)) {
            throw new Error(`Run not found: ${input.runId}`);
        }
        const row = this.agentMessageRepo.send(input);
        return this.toAgentMessageView(row);
    }
    agentMessageList(input) {
        return this.agentMessageRepo.list(input).map((row) => this.toAgentMessageView(row));
    }
    agentMessageRead(input) {
        const row = this.agentMessageRepo.markRead(input);
        return this.toAgentMessageView(row);
    }
    orchestratorEvent(input) {
        const row = this.orchestratorRepo.logEvent(input);
        this.recordTransitionCheckpoint('orchestrator-event', {
            runId: input.runId,
            command: 'orchestrator-event',
            payload: {
                eventType: input.eventType,
                level: input.level ?? 'info',
                agentName: input.agentName ?? '',
            },
        });
        return this.toOrchestratorEventView(row);
    }
    runSnapshot(runId) {
        const run = this.runGet(runId);
        const sessions = this.orchestratorRepo.listAgentSessions(runId).map((row) => this.toAgentSessionView(row));
        const events = this.orchestratorRepo.listEvents(runId).map((row) => this.toOrchestratorEventView(row));
        return { run, sessions, events };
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
    toRunView(row) {
        return {
            id: row.id,
            feature: row.feature_slug,
            mode: row.mode,
            command: row.command,
            status: row.status,
            startedAt: row.started_at,
            completedAt: row.completed_at,
            metadata: (0, shared_js_1.parseJson)(row.metadata, {}),
        };
    }
    toAgentSessionView(row) {
        return {
            id: row.id,
            runId: row.run_id,
            agentName: row.agent_name,
            capability: row.capability,
            taskId: row.task_id,
            parentAgent: row.parent_agent,
            state: row.state,
            turns: row.turns,
            startedAt: row.started_at,
            lastActivityAt: row.last_activity_at,
            completedAt: row.completed_at,
            metadata: (0, shared_js_1.parseJson)(row.metadata, {}),
        };
    }
    toOrchestratorEventView(row) {
        return {
            id: row.id,
            runId: row.run_id,
            sessionId: row.session_id,
            agentName: row.agent_name,
            eventType: row.event_type,
            level: row.level,
            data: (0, shared_js_1.parseJson)(row.data, {}),
            createdAt: row.created_at,
        };
    }
    toAgentMessageView(row) {
        return {
            id: row.id,
            runId: row.run_id,
            fromAgent: row.from_agent,
            toAgent: row.to_agent,
            subject: row.subject,
            body: row.body,
            status: row.status,
            createdAt: row.created_at,
            readAt: row.read_at,
            metadata: (0, shared_js_1.parseJson)(row.metadata, {}),
        };
    }
    toCheckpointView(row) {
        return {
            id: row.id,
            runId: row.run_id,
            feature: row.feature_slug,
            command: row.command,
            step: row.step,
            type: row.checkpoint_type,
            payload: (0, shared_js_1.parseJson)(row.payload, {}),
            createdAt: row.created_at,
        };
    }
    reconcileMissingRunsFromCheckpoints(runIds) {
        const recovered = [];
        let closedIssues = 0;
        const uniqueRunIds = [...new Set(runIds.filter((runId) => runId.trim().length > 0))];
        for (const runId of uniqueRunIds) {
            const checkpoints = this.checkpointRepo.listRecent(25, { runId });
            if (checkpoints.length === 0) {
                continue;
            }
            const latest = checkpoints[0];
            const mergedByCheckpoint = checkpoints.some((row) => this.checkpointIndicatesMerged(row));
            const taskHints = this.extractCheckpointTaskHints(checkpoints);
            let closedForRun = 0;
            for (const task of taskHints) {
                const mergedByTaskStatus = task.status === 'merged';
                const mergedByAncestry = !!task.branch
                    && this.sessionService.isBranchMergedIntoTarget(task.branch, task.targetBranch || 'HEAD').merged;
                if (!(mergedByCheckpoint || mergedByTaskStatus || mergedByAncestry)) {
                    continue;
                }
                const reason = mergedByCheckpoint
                    ? `reconciled:checkpoint:${latest.step}`
                    : mergedByTaskStatus
                        ? 'reconciled:checkpoint-task-status'
                        : 'reconciled:checkpoint-git-ancestry';
                if (this.sessionService.closeIssueFromReconcile(task.issueId, reason)) {
                    closedForRun += 1;
                }
            }
            closedIssues += closedForRun;
            recovered.push({
                runId,
                checkpointId: latest.id,
                step: latest.step,
                tasks: taskHints.length,
                closedIssues: closedForRun,
                mergedByCheckpoint,
            });
        }
        return {
            recoveredRuns: recovered.length,
            closedIssues,
            recovered,
        };
    }
    extractCheckpointTaskHints(rows) {
        const byIssueId = new Map();
        for (const row of rows.slice().reverse()) {
            const payload = (0, shared_js_1.parseJson)(row.payload, {});
            const defaultTargetBranch = typeof payload.targetBranch === 'string' ? payload.targetBranch : '';
            const tasksRaw = Array.isArray(payload.tasks) ? payload.tasks : [];
            for (const task of tasksRaw) {
                if (!task || typeof task !== 'object')
                    continue;
                const typed = task;
                const issueId = typeof typed.issueId === 'string'
                    ? typed.issueId.trim()
                    : (typeof typed.id === 'string' ? typed.id.trim() : '');
                if (!issueId)
                    continue;
                byIssueId.set(issueId, {
                    issueId,
                    branch: typeof typed.branch === 'string' ? typed.branch.trim() : '',
                    targetBranch: typeof typed.targetBranch === 'string'
                        ? typed.targetBranch.trim()
                        : defaultTargetBranch,
                    status: typeof typed.status === 'string' ? typed.status.trim() : '',
                });
            }
        }
        return [...byIssueId.values()];
    }
    checkpointIndicatesMerged(row) {
        if (row.step === 'session-cleanup') {
            return true;
        }
        if (row.step !== 'session-merge') {
            return false;
        }
        const payload = (0, shared_js_1.parseJson)(row.payload, {});
        if (payload.ok === false) {
            return false;
        }
        const status = typeof payload.status === 'string' ? payload.status : '';
        return status === 'merged';
    }
    suggestResumeCommand(input) {
        const featurePart = input.feature ? ` ${input.feature}` : '';
        if (input.run?.status === 'active') {
            if (input.run.mode === 'team') {
                return `/team status${featurePart}`;
            }
            return `/status`;
        }
        const phaseMap = {
            discuss: '/plan',
            plan: '/implement',
            implement: '/verify',
            verify: '/review',
            review: '/ship',
        };
        const base = phaseMap[input.phase] ?? '/status';
        if (base === '/status' || !input.feature) {
            return base;
        }
        return `${base}${featurePart}`;
    }
    isWorkerActor(actor) {
        const normalized = actor.trim().toLowerCase();
        if (!normalized)
            return false;
        return normalized === 'worker'
            || normalized.startsWith('worker-')
            || normalized.startsWith('impl-')
            || normalized.includes('implementer');
    }
    recordTransitionCheckpoint(inputStep, input) {
        try {
            this.checkpointRepo.create({
                runId: input.runId,
                feature: input.feature,
                command: input.command,
                step: inputStep,
                type: input.type ?? 'transition',
                payload: input.payload ?? {},
            });
        }
        catch {
            // Checkpoint persistence should not fail the primary command path.
        }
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
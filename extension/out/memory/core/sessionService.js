"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SessionService = void 0;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const node_child_process_1 = require("node:child_process");
const shared_js_1 = require("./repositories/shared.js");
function nowIso() {
    return new Date().toISOString();
}
class SessionService {
    workspaceRoot;
    sessionRepo;
    issuesRepo;
    eventRepo;
    ready;
    constructor(workspaceRoot, sessionRepo, issuesRepo, eventRepo, ready) {
        this.workspaceRoot = workspaceRoot;
        this.sessionRepo = sessionRepo;
        this.issuesRepo = issuesRepo;
        this.eventRepo = eventRepo;
        this.ready = ready;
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
        const baseBranch = input.baseBranch ?? 'HEAD';
        const gitRepo = this.isGitRepository();
        const baseCommit = gitRepo ? this.resolveBaseCommit(baseBranch) : '';
        if (gitRepo) {
            const setupResults = this.prepareSessionWorktrees(tasks, baseBranch);
            const session = this.sessionRepo.create({
                ...input,
                baseBranch,
                baseCommit,
                tasks,
            });
            this.sessionRepo.logEvent(session.id, 'session_setup_git_assets', {
                baseBranch,
                baseCommit,
                created: setupResults.filter((entry) => entry.branchCreated || entry.worktreeCreated).length,
                reused: setupResults.filter((entry) => !entry.branchCreated && !entry.worktreeCreated).length,
            });
            return this.toSessionStatusView(session);
        }
        const session = this.sessionRepo.create({
            ...input,
            baseBranch,
            baseCommit,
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
            const initialConflictFiles = this.getGitConflictFiles();
            const tier2 = this.autoResolveTier2(item.branch, initialConflictFiles);
            if (tier2.ok) {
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
                    conflictFiles: tier2.conflictFiles,
                    policy: 'incoming-keep',
                    stderr: tier2.stderr || tier1.stderr,
                });
                continue;
            }
            this.runGit(['merge', '--abort']);
            const conflictFiles = initialConflictFiles.length > 0 ? initialConflictFiles : this.getGitConflictFiles();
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
                tier2: { ok: tier2.ok, stderr: tier2.stderr, conflictFiles: tier2.conflictFiles },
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
    sessionReconcile(input = {}) {
        const scopedRunId = input.runId?.trim() ?? '';
        const scopedFeature = input.feature?.trim() ?? '';
        const activeSessions = scopedRunId
            ? (this.sessionRepo.getByRunId(scopedRunId) ? [this.sessionRepo.getByRunId(scopedRunId)] : [])
            : this.sessionRepo.getReconcileCandidates({ feature: scopedFeature || undefined });
        const repaired = [];
        const closedIssues = [];
        const ancestryConfirmed = [];
        const missingRuns = scopedRunId && activeSessions.length === 0 ? [scopedRunId] : [];
        for (const session of activeSessions) {
            const items = this.sessionRepo.getItems(session.id);
            const mergeSignals = new Map();
            for (const item of items) {
                if (item.status === 'merged') {
                    mergeSignals.set(item.id, 'item-status');
                    continue;
                }
                if (session.status === 'merged' || session.status === 'cleaned') {
                    mergeSignals.set(item.id, `session-status-${session.status}`);
                    this.sessionRepo.updateItem(item.id, {
                        status: 'merged',
                        mergedAt: item.merged_at || nowIso(),
                        resolvedTier: Math.max(item.resolved_tier, 1),
                    });
                    continue;
                }
                const ancestry = this.isBranchMergedIntoTarget(item.branch, session.target_branch);
                if (ancestry.merged) {
                    mergeSignals.set(item.id, 'git-ancestry');
                    this.sessionRepo.updateItem(item.id, {
                        status: 'merged',
                        mergedAt: item.merged_at || nowIso(),
                        resolvedTier: Math.max(item.resolved_tier, 1),
                    });
                    ancestryConfirmed.push({
                        runId: session.run_id,
                        issueId: item.issue_id,
                        branch: item.branch,
                        target: session.target_branch,
                    });
                    this.sessionRepo.logEvent(session.id, 'session_reconcile_item_merged', {
                        issueId: item.issue_id,
                        branch: item.branch,
                        reason: 'git_ancestry',
                        target: session.target_branch,
                    });
                }
            }
            for (const item of items) {
                const mergeReason = mergeSignals.get(item.id);
                if (!mergeReason)
                    continue;
                const closed = this.closeIssueFromReconcile(item.issue_id, `reconciled:${mergeReason}`);
                if (closed) {
                    closedIssues.push({
                        runId: session.run_id,
                        issueId: item.issue_id,
                        reason: mergeReason,
                    });
                }
            }
            const refreshedItems = this.sessionRepo.getItems(session.id);
            const allMerged = refreshedItems.length > 0 && refreshedItems.every((item) => item.status === 'merged');
            if (allMerged && session.status !== 'merged' && session.status !== 'cleaned') {
                this.sessionRepo.updateStatus(session.id, 'merged', {
                    mergedIndex: Math.max(...refreshedItems.map((item) => item.merge_order)),
                    resolvedTier: Math.max(1, ...refreshedItems.map((item) => item.resolved_tier)),
                });
                this.sessionRepo.logEvent(session.id, 'session_reconciled', { from: session.status, to: 'merged' });
                repaired.push({
                    runId: session.run_id,
                    from: session.status,
                    to: 'merged',
                    reason: 'all items merged after reconcile',
                });
            }
        }
        return {
            ok: true,
            activeSessions: activeSessions.length,
            repaired,
            closedIssues,
            ancestryConfirmed,
            missingRuns,
        };
    }
    resolveBaseCommit(baseBranch) {
        const result = this.runGit(['rev-parse', baseBranch]);
        if (result.exitCode !== 0) {
            return '';
        }
        return result.stdout;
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
    hasUnmergedEntries() {
        const unresolved = this.runGit(['ls-files', '-u']);
        if (unresolved.exitCode !== 0) {
            return true;
        }
        return unresolved.stdout.trim().length > 0;
    }
    autoResolveTier2(branch, conflictFiles) {
        if (conflictFiles.length === 0) {
            return {
                ok: false,
                stderr: `tier2 unavailable: no conflict files for ${branch}`,
                conflictFiles: [],
            };
        }
        for (const file of conflictFiles) {
            const keepIncoming = this.runGit(['checkout', '--theirs', '--', file]);
            if (keepIncoming.exitCode !== 0) {
                return {
                    ok: false,
                    stderr: keepIncoming.stderr || `failed to apply incoming policy to ${file}`,
                    conflictFiles,
                };
            }
        }
        const stage = this.runGit(['add', '--', ...conflictFiles]);
        if (stage.exitCode !== 0) {
            return {
                ok: false,
                stderr: stage.stderr || 'failed to stage tier2 conflict resolution',
                conflictFiles,
            };
        }
        if (this.hasUnmergedEntries()) {
            return {
                ok: false,
                stderr: 'unmerged entries remain after deterministic conflict resolution',
                conflictFiles,
            };
        }
        const commit = this.runGit(['commit', '--no-edit']);
        if (commit.exitCode !== 0) {
            return {
                ok: false,
                stderr: commit.stderr || 'failed to create merge commit after tier2 resolution',
                conflictFiles,
            };
        }
        return {
            ok: true,
            stderr: commit.stderr,
            conflictFiles,
        };
    }
    isBranchMergedIntoTarget(branch, targetBranch) {
        if (!this.isGitRepository()) {
            return { merged: false };
        }
        const targetRef = targetBranch === 'HEAD' ? 'HEAD' : targetBranch;
        const ancestry = this.runGit(['merge-base', '--is-ancestor', branch, targetRef]);
        if (ancestry.exitCode === 0) {
            return { merged: true };
        }
        if (ancestry.exitCode === 1) {
            return { merged: false };
        }
        return { merged: false, stderr: ancestry.stderr };
    }
    closeIssueFromReconcile(issueId, reason) {
        const issue = this.issuesRepo.findById(issueId);
        if (!issue)
            return false;
        if (issue.status === 'closed')
            return false;
        if (issue.issue_type === 'plan' || issue.issue_type === 'epic')
            return false;
        this.issuesRepo.markClosed(issueId, reason);
        this.eventRepo.log(issueId, 'closed', 'session-reconcile', {
            reason,
            source: 'session-reconcile',
        });
        return true;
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
                baseCommit: session.base_commit,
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
exports.SessionService = SessionService;
//# sourceMappingURL=sessionService.js.map
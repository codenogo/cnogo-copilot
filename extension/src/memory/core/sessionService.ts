import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  SessionCleanupInput,
  SessionMergeInput,
  SessionSetupInput,
  SessionStatusInput,
  WorktreeItemRow,
  WorktreeSessionRow,
} from './types.js';
import { IssuesRepository } from './repositories/issuesRepository.js';
import { EventRepository } from './repositories/eventRepository.js';
import { SessionRepository } from './repositories/sessionRepository.js';
import { parseJson } from './repositories/shared.js';

interface SessionStatusView {
  session: {
    id: string;
    runId: string;
    feature: string;
    baseBranch: string;
    targetBranch: string;
    status: string;
    mergeOrder: string[];
    mergedIndex: number;
    conflictIndex: number;
    conflictFiles: string[];
    resolvedTier: number;
    createdAt: string;
    updatedAt: string;
    cleanedAt: string;
  };
  items: Array<{
    id: number;
    issueId: string;
    branch: string;
    worktreePath: string;
    mergeOrder: number;
    status: string;
    mergedAt: string;
    conflictFiles: string[];
    resolvedTier: number;
  }>;
  events: Array<{
    id: number;
    eventType: string;
    data: Record<string, unknown>;
    createdAt: string;
  }>;
}

function nowIso(): string {
  return new Date().toISOString();
}

export class SessionService {
  private readonly workspaceRoot: string;
  private readonly sessionRepo: SessionRepository;
  private readonly issuesRepo: IssuesRepository;
  private readonly eventRepo: EventRepository;
  private readonly ready: (input?: { feature?: string; limit?: number }) => Array<{ id: string }>;

  constructor(
    workspaceRoot: string,
    sessionRepo: SessionRepository,
    issuesRepo: IssuesRepository,
    eventRepo: EventRepository,
    ready: (input?: { feature?: string; limit?: number }) => Array<{ id: string }>,
  ) {
    this.workspaceRoot = workspaceRoot;
    this.sessionRepo = sessionRepo;
    this.issuesRepo = issuesRepo;
    this.eventRepo = eventRepo;
    this.ready = ready;
  }

  sessionSetup(input: SessionSetupInput): SessionStatusView {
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
          worktreePath: path.join(this.workspaceRoot, '.cnogo', 'worktrees', input.runId, issue.id),
          mergeOrder: index,
        })))
      .map((task) => ({
        ...task,
        worktreePath: path.isAbsolute(task.worktreePath)
          ? task.worktreePath
          : path.resolve(this.workspaceRoot, task.worktreePath),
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

  sessionStatus(input: SessionStatusInput): SessionStatusView {
    const session = this.sessionRepo.getByRunId(input.runId);
    if (!session) {
      throw new Error(`Session not found: ${input.runId}`);
    }
    return this.toSessionStatusView(session);
  }

  sessionMerge(input: SessionMergeInput): Record<string, unknown> {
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

  sessionCleanup(input: SessionCleanupInput): Record<string, unknown> {
    const session = this.sessionRepo.getByRunId(input.runId);
    if (!session) {
      throw new Error(`Session not found: ${input.runId}`);
    }

    const items = this.sessionRepo.getItems(session.id);
    const worktreeResults: Array<{ path: string; removed: boolean; stderr: string }> = [];
    const branchResults: Array<{ branch: string; deleted: boolean; stderr: string }> = [];

    for (const item of items) {
      if (item.worktree_path && fs.existsSync(item.worktree_path)) {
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

  sessionReconcile(): Record<string, unknown> {
    const activeSessions = this.sessionRepo.getActiveSessions();
    const repaired: Array<{ runId: string; from: string; to: string; reason: string }> = [];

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

  runGit(args: string[]): { exitCode: number; stdout: string; stderr: string } {
    const result = spawnSync('git', args, {
      cwd: this.workspaceRoot,
      encoding: 'utf-8',
    });

    return {
      exitCode: result.status ?? (result.error ? 1 : 0),
      stdout: result.stdout?.trim() ?? '',
      stderr: result.stderr?.trim() ?? (result.error?.message ?? ''),
    };
  }

  getGitConflictFiles(): string[] {
    const result = this.runGit(['diff', '--name-only', '--diff-filter=U']);
    if (result.exitCode !== 0) {
      return [];
    }
    return result.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  }

  isGitRepository(): boolean {
    return this.runGit(['rev-parse', '--is-inside-work-tree']).exitCode === 0;
  }

  listKnownWorktrees(): Set<string> {
    const result = this.runGit(['worktree', 'list', '--porcelain']);
    if (result.exitCode !== 0) {
      return new Set();
    }

    const paths = new Set<string>();
    for (const line of result.stdout.split(/\r?\n/)) {
      if (!line.startsWith('worktree ')) continue;
      const worktreePath = line.slice('worktree '.length).trim();
      if (!worktreePath) continue;
      paths.add(path.resolve(worktreePath));
    }
    return paths;
  }

  prepareSessionWorktrees(
    tasks: Array<{ issueId: string; branch: string; worktreePath: string; mergeOrder: number }>,
    baseBranch: string,
  ): Array<{ issueId: string; branch: string; worktreePath: string; branchCreated: boolean; worktreeCreated: boolean }> {
    const knownWorktrees = this.listKnownWorktrees();
    const results: Array<{ issueId: string; branch: string; worktreePath: string; branchCreated: boolean; worktreeCreated: boolean }> = [];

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

      const worktreePath = path.resolve(task.worktreePath);
      let worktreeCreated = false;
      if (!knownWorktrees.has(worktreePath)) {
        if (fs.existsSync(worktreePath)) {
          throw new Error(`Worktree path already exists and is not registered: ${worktreePath}`);
        }
        fs.mkdirSync(path.dirname(worktreePath), { recursive: true });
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

  toSessionStatusView(session: WorktreeSessionRow): SessionStatusView {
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
        mergeOrder: parseJson<string[]>(session.merge_order, []),
        mergedIndex: session.merged_index,
        conflictIndex: session.conflict_index,
        conflictFiles: parseJson<string[]>(session.conflict_files, []),
        resolvedTier: session.resolved_tier,
        createdAt: session.created_at,
        updatedAt: session.updated_at,
        cleanedAt: session.cleaned_at,
      },
      items: items.map((item) => this.toSessionItem(item)),
      events: events.map((event) => ({
        id: event.id,
        eventType: event.event_type,
        data: parseJson<Record<string, unknown>>(event.data, {}),
        createdAt: event.created_at,
      })),
    };
  }

  toSessionItem(item: WorktreeItemRow): SessionStatusView['items'][number] {
    return {
      id: item.id,
      issueId: item.issue_id,
      branch: item.branch,
      worktreePath: item.worktree_path,
      mergeOrder: item.merge_order,
      status: item.status,
      mergedAt: item.merged_at,
      conflictFiles: parseJson<string[]>(item.conflict_files, []),
      resolvedTier: item.resolved_tier,
    };
  }
}

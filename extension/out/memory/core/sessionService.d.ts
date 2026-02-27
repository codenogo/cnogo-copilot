import { SessionCleanupInput, SessionMergeInput, SessionSetupInput, SessionStatusInput, WorktreeItemRow, WorktreeSessionRow } from './types.js';
import { IssuesRepository } from './repositories/issuesRepository.js';
import { EventRepository } from './repositories/eventRepository.js';
import { SessionRepository } from './repositories/sessionRepository.js';
interface SessionStatusView {
    session: {
        id: string;
        runId: string;
        feature: string;
        baseBranch: string;
        baseCommit: string;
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
export declare class SessionService {
    private readonly workspaceRoot;
    private readonly sessionRepo;
    private readonly issuesRepo;
    private readonly eventRepo;
    private readonly ready;
    constructor(workspaceRoot: string, sessionRepo: SessionRepository, issuesRepo: IssuesRepository, eventRepo: EventRepository, ready: (input?: {
        feature?: string;
        limit?: number;
    }) => Array<{
        id: string;
    }>);
    sessionSetup(input: SessionSetupInput): SessionStatusView;
    sessionStatus(input: SessionStatusInput): SessionStatusView;
    sessionMerge(input: SessionMergeInput): Record<string, unknown>;
    sessionCleanup(input: SessionCleanupInput): Record<string, unknown>;
    sessionReconcile(input?: {
        runId?: string;
        feature?: string;
    }): Record<string, unknown>;
    resolveBaseCommit(baseBranch: string): string;
    runGit(args: string[]): {
        exitCode: number;
        stdout: string;
        stderr: string;
    };
    getGitConflictFiles(): string[];
    hasUnmergedEntries(): boolean;
    autoResolveTier2(branch: string, conflictFiles: string[]): {
        ok: boolean;
        stderr: string;
        conflictFiles: string[];
    };
    isBranchMergedIntoTarget(branch: string, targetBranch: string): {
        merged: boolean;
        stderr?: string;
    };
    closeIssueFromReconcile(issueId: string, reason: string): boolean;
    isGitRepository(): boolean;
    listKnownWorktrees(): Set<string>;
    prepareSessionWorktrees(tasks: Array<{
        issueId: string;
        branch: string;
        worktreePath: string;
        mergeOrder: number;
    }>, baseBranch: string): Array<{
        issueId: string;
        branch: string;
        worktreePath: string;
        branchCreated: boolean;
        worktreeCreated: boolean;
    }>;
    toSessionStatusView(session: WorktreeSessionRow): SessionStatusView;
    toSessionItem(item: WorktreeItemRow): SessionStatusView['items'][number];
}
export {};

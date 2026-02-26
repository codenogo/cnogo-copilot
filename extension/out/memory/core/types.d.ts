export type MemoryIssueType = 'epic' | 'plan' | 'task' | 'subtask' | 'bug' | 'quick' | 'background';
export type MemoryIssueStatus = 'open' | 'in_progress' | 'closed';
export type MemoryIssueState = 'open' | 'in_progress' | 'done_by_worker' | 'verified' | 'closed' | 'ready_to_close';
export type DependencyType = 'blocks' | 'parent-child' | 'related' | 'discovered-from';
export type WorkflowPhase = 'idle' | 'discuss' | 'plan' | 'implement' | 'verify' | 'review' | 'ship';
export type MemoryCommandName = 'init' | 'create' | 'show' | 'list' | 'claim' | 'report-done' | 'close' | 'release' | 'update' | 'history' | 'takeover' | 'ready' | 'prime' | 'stats' | 'stalled' | 'checkpoint' | 'add-dep' | 'graph' | 'cycles' | 'phase-get' | 'phase-set' | 'sync' | 'import' | 'export' | 'session-setup' | 'session-status' | 'session-merge' | 'session-cleanup' | 'session-reconcile';
export interface MemoryCommandInput {
    command: MemoryCommandName;
    args?: Record<string, unknown>;
    json?: boolean;
}
export interface MemoryCommandResult {
    ok: boolean;
    exitCode: number;
    stdout: string;
    stderr: string;
    error?: string;
    data?: unknown;
}
export interface MemoryIssueRow {
    id: string;
    content_hash: string;
    title: string;
    description: string;
    status: MemoryIssueStatus;
    state: MemoryIssueState;
    issue_type: MemoryIssueType;
    priority: number;
    assignee: string;
    owner_actor: string;
    feature_slug: string;
    plan_number: string;
    phase: 'discuss' | 'plan' | 'implement' | 'review' | 'ship';
    close_reason: string;
    metadata: string;
    created_at: string;
    updated_at: string;
    closed_at: string;
}
export interface DependencyRow {
    issue_id: string;
    depends_on_id: string;
    dep_type: DependencyType;
    created_at: string;
}
export interface EventRow {
    id: number;
    issue_id: string;
    event_type: string;
    actor: string;
    data: string;
    created_at: string;
}
export interface LabelRow {
    issue_id: string;
    label: string;
}
export interface FeaturePhaseRow {
    feature_slug: string;
    phase: Exclude<WorkflowPhase, 'idle'>;
    updated_at: string;
}
export type WorktreeSessionStatus = 'active' | 'conflict' | 'merged' | 'cleaned';
export interface WorktreeSessionRow {
    id: string;
    run_id: string;
    feature_slug: string;
    base_branch: string;
    target_branch: string;
    merge_order: string;
    status: WorktreeSessionStatus;
    created_at: string;
    updated_at: string;
    merged_index: number;
    conflict_index: number;
    conflict_files: string;
    resolved_tier: number;
    cleaned_at: string;
}
export type WorktreeItemStatus = 'pending' | 'merged' | 'conflict' | 'skipped';
export interface WorktreeItemRow {
    id: number;
    session_id: string;
    issue_id: string;
    branch: string;
    worktree_path: string;
    merge_order: number;
    status: WorktreeItemStatus;
    merged_at: string;
    conflict_files: string;
    resolved_tier: number;
    created_at: string;
    updated_at: string;
}
export interface CreateIssueInput {
    title: string;
    description?: string;
    issueType?: MemoryIssueType;
    priority?: number;
    feature?: string;
    planNumber?: string;
    parentId?: string;
    phase?: 'discuss' | 'plan' | 'implement' | 'review' | 'ship';
    labels?: string[];
    metadata?: Record<string, unknown>;
}
export interface UpdateIssueInput {
    id: string;
    title?: string;
    description?: string;
    priority?: number;
    assignee?: string;
    ownerActor?: string;
    status?: MemoryIssueStatus;
    state?: MemoryIssueState;
    phase?: 'discuss' | 'plan' | 'implement' | 'review' | 'ship';
    metadata?: Record<string, unknown>;
    actor?: string;
}
export interface ListIssuesInput {
    feature?: string;
    status?: MemoryIssueStatus;
    state?: MemoryIssueState;
    type?: MemoryIssueType;
    assignee?: string;
    ownerActor?: string;
    limit?: number;
}
export interface StalledQueryInput {
    feature?: string;
    minutes?: number;
    limit?: number;
}
export interface SessionSetupInput {
    runId: string;
    feature: string;
    baseBranch?: string;
    targetBranch?: string;
    tasks: Array<{
        issueId: string;
        branch: string;
        worktreePath: string;
        mergeOrder: number;
    }>;
}
export interface SessionMergeInput {
    runId: string;
}
export interface SessionCleanupInput {
    runId: string;
    deleteBranches?: boolean;
}
export interface SessionStatusInput {
    runId: string;
}
export interface PhaseSetInput {
    feature: string;
    phase: Exclude<WorkflowPhase, 'idle'>;
}
export interface PhaseGetInput {
    feature: string;
}
export interface AddDependencyInput {
    issueId: string;
    dependsOnId: string;
    depType?: DependencyType;
}
export interface ExportInput {
    outputPath?: string;
}
export interface ImportInput {
    inputPath?: string;
}

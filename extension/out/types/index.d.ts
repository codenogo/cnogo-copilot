export type WorkflowPhase = 'idle' | 'discuss' | 'plan' | 'implement' | 'verify' | 'review' | 'ship';
export type PhaseTransition = {
    from: WorkflowPhase;
    to: WorkflowPhase;
    guard?: string;
};
export type ObjectType = 'epic' | 'plan' | 'task' | 'subtask' | 'bug' | 'quick' | 'background';
export type ActorRole = 'leader' | 'worker' | 'hook';
export type TaskState = 'open' | 'in_progress' | 'done_by_worker' | 'verified' | 'closed';
export type PlanEpicState = 'open' | 'ready_to_close' | 'closed';
export type IssueStatus = 'open' | 'in_progress' | 'closed';
export type CloseReason = 'completed' | 'rejected' | 'superseded' | 'blocked' | 'failed';
export type DependencyType = 'blocks' | 'parent-child' | 'related' | 'discovered-from';
export type EnforcementLevel = 'off' | 'warn' | 'error';
export interface Issue {
    id: string;
    title: string;
    contentHash: string;
    description: string;
    status: IssueStatus;
    state: TaskState | PlanEpicState;
    issueType: ObjectType;
    priority: number;
    assignee: string;
    ownerActor: string;
    featureSlug: string;
    planNumber: string;
    phase: WorkflowPhase;
    closeReason: string;
    metadata: Record<string, unknown>;
    createdAt: string;
    updatedAt: string;
    closedAt: string;
    labels: string[];
    deps: Dependency[];
    blocksIssues: string[];
    recentEvents: IssueEvent[];
}
export interface Dependency {
    issueId: string;
    dependsOnId: string;
    depType: DependencyType;
    createdAt: string;
}
export interface IssueEvent {
    id: number;
    issueId: string;
    eventType: string;
    actor: string;
    data: Record<string, unknown>;
    createdAt: string;
}
export type ArtifactType = 'CONTEXT' | 'PLAN' | 'SUMMARY' | 'REVIEW' | 'VERIFY';
export type ArtifactData = ContextArtifact | PlanArtifact | SummaryArtifact | ReviewArtifact | VerifyArtifact;
export interface ContextArtifact {
    schemaVersion: number;
    feature: string;
    title: string;
    discussedAt: string;
    memoryEpicId: string;
    status: 'discussed' | 'planned' | 'implemented' | 'verified' | 'reviewed' | 'shipped';
    decisions: Decision[];
    requirements: string[];
    constraints: string[];
    outOfScope: string[];
}
export interface Decision {
    question: string;
    answer: string;
    rationale: string;
}
export interface PlanArtifact {
    schemaVersion: number;
    feature: string;
    planNumber: number;
    generatedAt: string;
    memoryEpicId: string;
    memoryPlanId: string;
    tasks: PlanTask[];
}
export interface PlanTask {
    name: string;
    action: string;
    files: string[];
    verify: string[];
    blockedBy: number[];
    tdd: TddSpec;
    memoryId: string;
    microSteps?: string[];
}
export interface TddSpec {
    required: boolean;
    failingVerify: string[];
    passingVerify: string[];
    reason: string;
}
export interface SummaryArtifact {
    schemaVersion: number;
    feature: string;
    planNumber: number;
    runId: string;
    generatedAt: string;
    status: 'started' | 'running' | 'failed' | 'completed';
    tasks: WorkerTask[];
    conflicts?: FileConflict[];
}
export interface WorkerTask {
    taskId: string;
    title: string;
    state: 'queued' | 'running' | 'failed' | 'done' | 'skipped';
    attempt: number;
    actor: string;
    worktree: string | null;
}
export interface FileConflict {
    file: string;
    tasks: string[];
    severity: 'advisory' | 'forbidden_overlap';
}
export interface ReviewArtifact {
    schemaVersion: number;
    feature: string;
    generatedAt: string;
    stage1: ReviewStage;
    stage2: ReviewStage;
    decision: 'pass' | 'fail';
    blockingReasons: string[];
}
export interface ReviewStage {
    status: 'pass' | 'fail';
    score?: number;
    findings: ReviewFinding[];
}
export interface ReviewFinding {
    file: string;
    line?: number;
    severity: 'error' | 'warning' | 'info';
    message: string;
    axis?: string;
}
export interface VerifyArtifact {
    schemaVersion: number;
    feature: string;
    generatedAt: string;
    result: 'pass' | 'fail';
    evidence: VerifyEvidence[];
}
export interface VerifyEvidence {
    command: string;
    result: 'pass' | 'fail';
    output?: string;
}
export interface TaskDescV2 {
    taskId: string;
    planTaskIndex: number;
    title: string;
    action: string;
    fileScope: {
        paths: string[];
        forbidden: string[];
    };
    commands: {
        verify: string[];
    };
    completionFooter: string;
    blockedBy: number[];
    microSteps: string[];
    tdd: TddSpec;
    skipped: boolean;
    autoExpandedPaths: string[];
}
export type DeepPartial<T> = {
    [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K];
};
export interface WorkflowConfig {
    version: number;
    repoShape: string;
    performance: PerformanceConfig;
    research: ResearchConfig;
    enforcement: EnforcementConfig;
    freshness: FreshnessConfig;
    invariants: InvariantsConfig;
    entropy?: EntropyConfig;
    packages?: PackageConfig[];
    cascadePatterns?: CascadePattern[];
    agentTeams: AgentTeamsConfig;
    review: ReviewConfig;
    maxTasksPerPlan: number;
}
export interface ResearchConfig {
    mode: string;
    minSources: number;
}
export interface ReviewConfig {
    minScore: number;
}
export interface PerformanceConfig {
    postEditFormat: string;
    postEditFormatScope?: string;
    changedFilesFallback?: string;
    checkScope?: string;
    commandTimeoutSec?: number;
    outputCompaction: OutputCompactionConfig;
    outputRecovery: OutputRecoveryConfig;
    tokenTelemetry: TokenTelemetryConfig;
    bootstrapContext: BootstrapContextConfig;
    hookOptimization?: HookOptimizationConfig;
    tokenBudgets: TokenBudgets;
}
export interface OutputCompactionConfig {
    enabled: boolean;
    maxLines: number;
    failTailLines: number;
    passLines: number;
    dedupe: boolean;
}
export interface OutputRecoveryConfig {
    enabled: boolean;
    mode: string;
    minChars?: number;
    maxFiles?: number;
    maxFileSize?: number;
    directory?: string;
}
export interface TokenTelemetryConfig {
    enabled: boolean;
}
export interface BootstrapContextConfig {
    enabled: boolean;
    rootClaudeWordMax: number;
    workflowClaudeWordMax: number;
    commandSetWordMax: number;
}
export interface HookOptimizationConfig {
    enabled: boolean;
    logFile: string;
    mode: string;
    showSuggestions: boolean;
}
export interface EnforcementConfig {
    monorepoVerifyScope: EnforcementLevel;
    operatingPrinciples: EnforcementLevel;
    tddMode: EnforcementLevel;
    verificationBeforeCompletion: EnforcementLevel;
    twoStageReview: EnforcementLevel;
    taskOwnership: EnforcementLevel;
}
export interface FreshnessConfig {
    enabled: boolean;
    contextMaxAgeDays: number;
    planMaxAgeDaysWithoutSummary: number;
    summaryMaxAgeDaysWithoutReview: number;
}
export interface InvariantsConfig {
    enabled: boolean;
    scanScope: string;
    maxFileLines: number;
    maxFileLinesExceptions: string[];
    maxLineLength: number;
    todoRequiresTicket: boolean;
    pythonBareExcept?: EnforcementLevel;
    forbiddenImportPatterns?: ForbiddenPattern[];
}
export interface ForbiddenPattern {
    pattern: string;
    mode: string;
    severity: EnforcementLevel;
    message: string;
}
export interface EntropyConfig {
    enabled: boolean;
    mode: string;
    maxFilesPerTask: number;
    maxTasksPerRun: number;
}
export interface PackageConfig {
    name: string;
    kind: string;
    path: string;
    commands: Record<string, string>;
}
export interface CascadePattern {
    glob: string;
    importPattern: string;
}
export interface AgentTeamsConfig {
    enabled: boolean;
    delegateMode: boolean;
    staleIndicatorMinutes: number;
    maxTakeoversPerTask: number;
    worktreeMode?: string;
    maxParallelWorkers?: number;
    defaultCompositions: Record<string, string[]>;
}
export interface TokenBudgets {
    enabled: boolean;
    commandWordMax: number;
    commandsTotalWordMax?: number;
    contextWordMax: number;
    planWordMax: number;
    summaryWordMax: number;
    reviewWordMax: number;
    researchWordMax?: number;
    brainstormWordMax?: number;
}
export type SlashCommand = 'discuss' | 'plan' | 'implement' | 'verify' | 'review' | 'ship' | 'quick' | 'team' | 'spawn' | 'status' | 'debug' | 'init' | 'research' | 'doctor';
export interface CommandContext {
    command: SlashCommand;
    args: string;
    feature?: string;
    planNumber?: number;
}
export type AgentName = 'meridian-orchestrator' | 'meridian-implementer' | 'meridian-debugger' | 'meridian-resolver' | 'meridian-reviewer' | 'meridian-planner';
export type AgentModel = 'opus' | 'sonnet' | 'haiku' | 'gpt-4o' | 'o4-mini';
export interface AgentDefinition {
    name: AgentName;
    model: AgentModel;
    maxTurns: number;
    tools: string[];
    handoffs: AgentName[];
    role: string;
}
export interface WorktreeInfo {
    taskId: string;
    branch: string;
    path: string;
    status: 'created' | 'executing' | 'completed' | 'merged' | 'conflict' | 'cleaned';
}
export interface MergeResult {
    taskId: string;
    success: boolean;
    conflictFiles: string[];
    tier: 1 | 2 | 3;
}
export interface WorktreeSession {
    schemaVersion: number;
    feature: string;
    runId: string;
    baseCommit: string;
    baseBranch: string;
    phase: 'setup' | 'executing' | 'merging' | 'merged' | 'verified' | 'cleaned';
    worktrees: WorktreeInfo[];
    mergeOrder: string[];
    mergedSoFar: string[];
}
export type HookTrigger = 'before-terminal' | 'before-commit' | 'after-tool-use';
export interface HookDefinition {
    name: string;
    trigger: HookTrigger;
    enabled: boolean;
    action: (context: HookContext) => Promise<HookResult>;
}
export interface HookContext {
    command?: string;
    files?: string[];
    toolName?: string;
    tokenUsage?: {
        input: number;
        output: number;
    };
}
export interface HookResult {
    allowed: boolean;
    reason?: string;
    warnings?: string[];
}
export interface DashboardState {
    phase: WorkflowPhase;
    feature: string | null;
    activeTasks: WorkerTask[];
    completedTasks: number;
    totalTasks: number;
    tokenUsage: {
        input: number;
        output: number;
        cost: number;
    };
    agents: AgentStatus[];
}
export interface AgentStatus {
    name: string;
    taskId: string | null;
    state: 'idle' | 'working' | 'stalled' | 'done';
    turns: number;
    startedAt: string | null;
}
export interface MemoryToolResult {
    ok: boolean;
    data?: unknown;
    error?: string;
}
export interface MemoryIssueView {
    id?: string;
    title?: string;
    status?: string;
    type?: string;
    feature?: string;
    assignee?: string;
    state?: string;
    deps?: Array<{
        depType?: string;
        dependsOnId?: string;
    }>;
}
export interface WorkflowResource {
    uri: string;
    name: string;
    mimeType: string;
}

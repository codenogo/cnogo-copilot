import { AddDependencyInput, RemoveDependencyInput, AgentMessageListInput, AgentMessageReadInput, AgentMessageSendInput, AgentMessageStatus, AgentSessionCompleteInput, AgentSessionStartInput, AgentSessionUpdateInput, CreateIssueInput, ExportInput, ImportInput, ListIssuesInput, OrchestratorEventInput, MemoryIssueState, MemoryIssueStatus, MemoryIssueType, OrchestratorEventLevel, RunCompleteInput, CheckpointQueryInput, CheckpointStoreInput, PhaseGetInput, PhaseSetInput, RunStartInput, ResumeBootstrapInput, SessionReconcileInput, SessionCleanupInput, SessionMergeInput, SessionSetupInput, SessionStatusInput, StalledQueryInput, UpdateIssueInput } from './types.js';
interface IssueView {
    id: string;
    title: string;
    description: string;
    issueType: MemoryIssueType;
    status: MemoryIssueStatus;
    state: MemoryIssueState;
    priority: number;
    feature: string;
    planNumber: string;
    phase: string;
    assignee: string;
    ownerActor: string;
    closeReason: string;
    metadata: Record<string, unknown>;
    createdAt: string;
    updatedAt: string;
    closedAt: string;
    labels: string[];
    deps: Array<{
        issueId: string;
        dependsOnId: string;
        depType: string;
    }>;
    blocksIssues: string[];
}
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
interface RunView {
    id: string;
    feature: string;
    mode: 'solo' | 'team';
    command: string;
    status: 'active' | 'completed' | 'failed' | 'cancelled';
    startedAt: string;
    completedAt: string;
    metadata: Record<string, unknown>;
}
interface AgentSessionView {
    id: string;
    runId: string;
    agentName: string;
    capability: string;
    taskId: string;
    parentAgent: string;
    state: 'queued' | 'working' | 'stalled' | 'done' | 'failed' | 'cancelled';
    turns: number;
    startedAt: string;
    lastActivityAt: string;
    completedAt: string;
    metadata: Record<string, unknown>;
}
interface OrchestratorEventView {
    id: number;
    runId: string;
    sessionId: string;
    agentName: string;
    eventType: string;
    level: OrchestratorEventLevel;
    data: Record<string, unknown>;
    createdAt: string;
}
interface AgentMessageView {
    id: string;
    runId: string;
    fromAgent: string;
    toAgent: string;
    subject: string;
    body: string;
    status: AgentMessageStatus;
    createdAt: string;
    readAt: string;
    metadata: Record<string, unknown>;
}
interface RecoveryCheckpointView {
    id: number;
    runId: string;
    feature: string;
    command: string;
    step: string;
    type: 'transition' | 'resume' | 'manual';
    payload: Record<string, unknown>;
    createdAt: string;
}
export declare class MemoryEngine {
    private readonly workspaceRoot;
    private readonly db;
    private readonly issuesRepo;
    private readonly dependencyRepo;
    private readonly eventRepo;
    private readonly labelRepo;
    private readonly blockedCacheRepo;
    private readonly phaseRepo;
    private readonly sessionRepo;
    private readonly orchestratorRepo;
    private readonly agentMessageRepo;
    private readonly checkpointRepo;
    private readonly stateManager;
    private readonly dependencyEngine;
    private readonly sessionService;
    private readonly syncService;
    constructor(workspaceRoot: string);
    health(): Record<string, unknown>;
    dispose(): void;
    init(): Record<string, unknown>;
    create(input: CreateIssueInput): IssueView;
    show(id: string): IssueView;
    list(input: ListIssuesInput): IssueView[];
    update(input: UpdateIssueInput): IssueView;
    claim(id: string, actor: string): IssueView;
    reportDone(id: string, actor: string): IssueView;
    close(id: string, reason: string, actor: string): IssueView;
    release(id: string, actor: string): IssueView;
    history(id: string, limit: number): Array<{
        id: number;
        eventType: string;
        actor: string;
        data: Record<string, unknown>;
        createdAt: string;
    }>;
    takeover(id: string, to: string, reason: string, actor: string): IssueView;
    ready(input?: ListIssuesInput): IssueView[];
    prime(input?: {
        feature?: string;
        limit?: number;
    }): string;
    stats(feature?: string): Record<string, number>;
    stalled(input?: StalledQueryInput): IssueView[];
    checkpoint(feature?: string): Record<string, unknown>;
    checkpointStore(input: CheckpointStoreInput): RecoveryCheckpointView;
    checkpointLatest(input?: CheckpointQueryInput): RecoveryCheckpointView | null;
    resumeBootstrap(input?: ResumeBootstrapInput): Record<string, unknown>;
    addDependency(input: AddDependencyInput): Record<string, unknown>;
    removeDependency(input: RemoveDependencyInput): Record<string, unknown>;
    graph(feature?: string): Record<string, unknown>;
    cycles(feature?: string): string[][];
    phaseGet(input: PhaseGetInput): Record<string, unknown>;
    phaseSet(input: PhaseSetInput): Record<string, unknown>;
    exportJsonl(input?: ExportInput): Record<string, unknown>;
    importJsonl(input?: ImportInput): Record<string, unknown>;
    sync(input?: ExportInput): Record<string, unknown>;
    sessionSetup(input: SessionSetupInput): SessionStatusView;
    sessionStatus(input: SessionStatusInput): SessionStatusView;
    sessionMerge(input: SessionMergeInput): Record<string, unknown>;
    sessionCleanup(input: SessionCleanupInput): Record<string, unknown>;
    sessionReconcile(input?: SessionReconcileInput): Record<string, unknown>;
    runStart(input: RunStartInput): RunView;
    runActive(feature?: string, mode?: 'solo' | 'team'): RunView | null;
    runList(input?: {
        feature?: string;
        mode?: 'solo' | 'team';
        status?: 'active' | 'completed' | 'failed' | 'cancelled';
        limit?: number;
    }): RunView[];
    runGet(runId: string): RunView;
    runComplete(input: RunCompleteInput): RunView;
    agentSessionStart(input: AgentSessionStartInput): AgentSessionView;
    agentSessionUpdate(input: AgentSessionUpdateInput): AgentSessionView;
    agentSessionComplete(input: AgentSessionCompleteInput): AgentSessionView;
    agentMessageSend(input: AgentMessageSendInput): AgentMessageView;
    agentMessageList(input: AgentMessageListInput): AgentMessageView[];
    agentMessageRead(input: AgentMessageReadInput): AgentMessageView;
    orchestratorEvent(input: OrchestratorEventInput): OrchestratorEventView;
    runSnapshot(runId: string): {
        run: RunView;
        sessions: AgentSessionView[];
        events: OrchestratorEventView[];
    };
    private toIssueView;
    private toRunView;
    private toAgentSessionView;
    private toOrchestratorEventView;
    private toAgentMessageView;
    private toCheckpointView;
    private reconcileMissingRunsFromCheckpoints;
    private extractCheckpointTaskHints;
    private checkpointIndicatesMerged;
    private suggestResumeCommand;
    private isWorkerActor;
    private recordTransitionCheckpoint;
    private rebuildDerivedState;
    private graphSnapshot;
    private rebuildDependencyEngine;
    private generateIssueId;
}
export declare function formatMemoryOutput(data: unknown, asJson: boolean): string;
export declare function safeStringifyData(value: unknown): string;
export {};

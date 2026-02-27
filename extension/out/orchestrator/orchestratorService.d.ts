import type { MemoryService } from '../memory/memoryService.js';
export type OrchestratorRunMode = 'solo' | 'team';
export type OrchestratorRunStatus = 'active' | 'completed' | 'failed' | 'cancelled';
export type OrchestratorAgentState = 'queued' | 'working' | 'stalled' | 'done' | 'failed' | 'cancelled';
export type OrchestratorEventLevel = 'debug' | 'info' | 'warn' | 'error';
export type OrchestratorMessageStatus = 'queued' | 'delivered' | 'read';
export interface OrchestratorRun {
    id: string;
    feature: string;
    mode: OrchestratorRunMode;
    command: string;
    status: OrchestratorRunStatus;
    startedAt: string;
    completedAt: string;
    metadata: Record<string, unknown>;
}
export interface OrchestratorAgentSession {
    id: string;
    runId: string;
    agentName: string;
    capability: string;
    taskId: string;
    parentAgent: string;
    state: OrchestratorAgentState;
    turns: number;
    startedAt: string;
    lastActivityAt: string;
    completedAt: string;
    metadata: Record<string, unknown>;
}
export interface OrchestratorEvent {
    id: number;
    runId: string;
    sessionId: string;
    agentName: string;
    eventType: string;
    level: OrchestratorEventLevel;
    data: Record<string, unknown>;
    createdAt: string;
}
export interface OrchestratorAgentMessage {
    id: string;
    runId: string;
    fromAgent: string;
    toAgent: string;
    subject: string;
    body: string;
    status: OrchestratorMessageStatus;
    createdAt: string;
    readAt: string;
    metadata: Record<string, unknown>;
}
export interface OrchestratorRunSnapshot {
    run: OrchestratorRun;
    sessions: OrchestratorAgentSession[];
    events: OrchestratorEvent[];
}
interface EnsureRunInput {
    runId?: string;
    feature?: string;
    mode?: OrchestratorRunMode;
    command?: string;
    metadata?: Record<string, unknown>;
}
interface CompleteRunInput {
    runId: string;
    status?: Exclude<OrchestratorRunStatus, 'active'>;
    metadata?: Record<string, unknown>;
}
interface ListRunsInput {
    feature?: string;
    mode?: OrchestratorRunMode;
    status?: OrchestratorRunStatus;
    limit?: number;
}
interface StartAgentSessionInput {
    runId: string;
    agentName: string;
    capability?: string;
    taskId?: string;
    parentAgent?: string;
    state?: OrchestratorAgentState;
    turns?: number;
    metadata?: Record<string, unknown>;
}
interface CompleteAgentSessionInput {
    sessionId: string;
    state?: Extract<OrchestratorAgentState, 'done' | 'failed' | 'cancelled'>;
    metadata?: Record<string, unknown>;
}
interface LogEventInput {
    runId: string;
    eventType: string;
    level?: OrchestratorEventLevel;
    sessionId?: string;
    agentName?: string;
    data?: Record<string, unknown>;
}
interface SendAgentMessageInput {
    runId: string;
    fromAgent: string;
    toAgent: string;
    subject?: string;
    body?: string;
    status?: OrchestratorMessageStatus;
    metadata?: Record<string, unknown>;
}
interface ListAgentMessageInput {
    runId: string;
    fromAgent?: string;
    toAgent?: string;
    status?: OrchestratorMessageStatus;
    limit?: number;
}
export declare class OrchestratorService {
    private readonly memoryService;
    constructor(memoryService: MemoryService);
    ensureRun(input: EnsureRunInput): Promise<OrchestratorRun>;
    getActiveRun(feature?: string, mode?: OrchestratorRunMode): Promise<OrchestratorRun | null>;
    listRuns(input?: ListRunsInput): Promise<OrchestratorRun[]>;
    startRun(input: EnsureRunInput): Promise<OrchestratorRun>;
    getRun(runId: string): Promise<OrchestratorRun>;
    getRunSnapshot(runId: string): Promise<OrchestratorRunSnapshot>;
    completeRun(input: CompleteRunInput): Promise<OrchestratorRun>;
    startAgentSession(input: StartAgentSessionInput): Promise<OrchestratorAgentSession>;
    completeAgentSession(input: CompleteAgentSessionInput): Promise<OrchestratorAgentSession>;
    logEvent(input: LogEventInput): Promise<void>;
    sendAgentMessage(input: SendAgentMessageInput): Promise<OrchestratorAgentMessage>;
    listAgentMessages(input: ListAgentMessageInput): Promise<OrchestratorAgentMessage[]>;
    markAgentMessageRead(id: string): Promise<OrchestratorAgentMessage>;
    private execute;
}
export {};

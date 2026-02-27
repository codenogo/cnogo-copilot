import type Database from 'better-sqlite3';
import type { AgentSessionCompleteInput, AgentSessionRow, AgentSessionStartInput, AgentSessionUpdateInput, RunMode, RunStatus, OrchestratorEventInput, OrchestratorEventRow, RunCompleteInput, RunRow, RunStartInput } from '../types.js';
export declare class OrchestratorRepository {
    private readonly db;
    constructor(db: Database.Database);
    startRun(input: RunStartInput): RunRow;
    getRun(runId: string): RunRow | undefined;
    getActiveRun(feature?: string, mode?: 'solo' | 'team'): RunRow | undefined;
    listRuns(input?: {
        feature?: string;
        mode?: RunMode;
        status?: RunStatus;
        limit?: number;
    }): RunRow[];
    completeRun(input: RunCompleteInput): RunRow;
    startAgentSession(input: AgentSessionStartInput): AgentSessionRow;
    getAgentSession(sessionId: string): AgentSessionRow | undefined;
    listAgentSessions(runId: string): AgentSessionRow[];
    updateAgentSession(input: AgentSessionUpdateInput): AgentSessionRow;
    completeAgentSession(input: AgentSessionCompleteInput): AgentSessionRow;
    logEvent(input: OrchestratorEventInput): OrchestratorEventRow;
    listEvents(runId: string, limit?: number): OrchestratorEventRow[];
}

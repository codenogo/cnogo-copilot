import { AgentName, AgentStatus } from '../types/index.js';
/**
 * Tracks active agent sessions and their status.
 * Integrates with VS Code's Agent Sessions view.
 */
export declare class SessionTracker {
    private readonly sessions;
    /**
     * Start a new agent session.
     */
    startSession(agentName: AgentName, taskId: string | null, runId: string): string;
    /**
     * Record a turn in a session.
     */
    recordTurn(sessionId: string): void;
    /**
     * Mark a session as stalled.
     */
    markStalled(sessionId: string): void;
    /**
     * Complete a session.
     */
    completeSession(sessionId: string): void;
    /**
     * Get all active (non-completed) sessions.
     */
    getActiveSessions(): AgentSession[];
    /**
     * Get all sessions for a run.
     */
    getSessionsByRun(runId: string): AgentSession[];
    /**
     * Get agent status summaries for the dashboard.
     */
    getAgentStatuses(): AgentStatus[];
    /**
     * Check for stalled sessions (no activity for given threshold).
     */
    detectStalled(thresholdMinutes: number): AgentSession[];
    /**
     * Clean up completed sessions older than a threshold.
     */
    cleanup(maxAgeMinutes?: number): number;
}
interface AgentSession {
    id: string;
    agentName: AgentName;
    taskId: string | null;
    runId: string;
    state: 'idle' | 'working' | 'stalled' | 'done';
    turns: number;
    startedAt: string;
    lastActivityAt: string;
    completedAt?: string;
}
export {};

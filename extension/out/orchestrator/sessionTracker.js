"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SessionTracker = void 0;
/**
 * Tracks active agent sessions and their status.
 * Integrates with VS Code's Agent Sessions view.
 */
class SessionTracker {
    sessions = new Map();
    /**
     * Start a new agent session.
     */
    startSession(agentName, taskId, runId) {
        const sessionId = `session-${agentName}-${Date.now().toString(36)}`;
        this.sessions.set(sessionId, {
            id: sessionId,
            agentName,
            taskId,
            runId,
            state: 'working',
            turns: 0,
            startedAt: new Date().toISOString(),
            lastActivityAt: new Date().toISOString(),
        });
        return sessionId;
    }
    /**
     * Record a turn in a session.
     */
    recordTurn(sessionId) {
        const session = this.sessions.get(sessionId);
        if (session) {
            session.turns++;
            session.lastActivityAt = new Date().toISOString();
        }
    }
    /**
     * Mark a session as stalled.
     */
    markStalled(sessionId) {
        const session = this.sessions.get(sessionId);
        if (session) {
            session.state = 'stalled';
        }
    }
    /**
     * Complete a session.
     */
    completeSession(sessionId) {
        const session = this.sessions.get(sessionId);
        if (session) {
            session.state = 'done';
            session.completedAt = new Date().toISOString();
        }
    }
    /**
     * Get all active (non-completed) sessions.
     */
    getActiveSessions() {
        return [...this.sessions.values()].filter((s) => s.state !== 'done');
    }
    /**
     * Get all sessions for a run.
     */
    getSessionsByRun(runId) {
        return [...this.sessions.values()].filter((s) => s.runId === runId);
    }
    /**
     * Get agent status summaries for the dashboard.
     */
    getAgentStatuses() {
        const statusMap = new Map();
        for (const session of this.sessions.values()) {
            const existing = statusMap.get(session.agentName);
            // Keep the most recent session per agent
            if (!existing || session.startedAt > (existing.startedAt ?? '')) {
                statusMap.set(session.agentName, {
                    name: session.agentName,
                    taskId: session.taskId,
                    state: session.state,
                    turns: session.turns,
                    startedAt: session.startedAt,
                });
            }
        }
        return [...statusMap.values()];
    }
    /**
     * Check for stalled sessions (no activity for given threshold).
     */
    detectStalled(thresholdMinutes) {
        const threshold = Date.now() - thresholdMinutes * 60 * 1000;
        const stalled = [];
        for (const session of this.sessions.values()) {
            if (session.state === 'working') {
                const lastActivity = new Date(session.lastActivityAt).getTime();
                if (lastActivity < threshold) {
                    stalled.push(session);
                }
            }
        }
        return stalled;
    }
    /**
     * Clean up completed sessions older than a threshold.
     */
    cleanup(maxAgeMinutes = 60) {
        const threshold = Date.now() - maxAgeMinutes * 60 * 1000;
        let removed = 0;
        for (const [id, session] of this.sessions) {
            if (session.state === 'done' && session.completedAt) {
                if (new Date(session.completedAt).getTime() < threshold) {
                    this.sessions.delete(id);
                    removed++;
                }
            }
        }
        return removed;
    }
}
exports.SessionTracker = SessionTracker;
//# sourceMappingURL=sessionTracker.js.map
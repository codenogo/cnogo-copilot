import { AgentName, AgentStatus } from '../types/index.js';

/**
 * Tracks active agent sessions and their status.
 * Integrates with VS Code's Agent Sessions view.
 */
export class SessionTracker {
  private readonly sessions: Map<string, AgentSession> = new Map();

  /**
   * Start a new agent session.
   */
  startSession(
    agentName: AgentName,
    taskId: string | null,
    runId: string,
  ): string {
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
  recordTurn(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.turns++;
      session.lastActivityAt = new Date().toISOString();
    }
  }

  /**
   * Mark a session as stalled.
   */
  markStalled(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.state = 'stalled';
    }
  }

  /**
   * Complete a session.
   */
  completeSession(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.state = 'done';
      session.completedAt = new Date().toISOString();
    }
  }

  /**
   * Get all active (non-completed) sessions.
   */
  getActiveSessions(): AgentSession[] {
    return [...this.sessions.values()].filter((s) => s.state !== 'done');
  }

  /**
   * Get all sessions for a run.
   */
  getSessionsByRun(runId: string): AgentSession[] {
    return [...this.sessions.values()].filter((s) => s.runId === runId);
  }

  /**
   * Get agent status summaries for the dashboard.
   */
  getAgentStatuses(): AgentStatus[] {
    const statusMap = new Map<string, AgentStatus>();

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
  detectStalled(thresholdMinutes: number): AgentSession[] {
    const threshold = Date.now() - thresholdMinutes * 60 * 1000;
    const stalled: AgentSession[] = [];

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
  cleanup(maxAgeMinutes: number = 60): number {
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

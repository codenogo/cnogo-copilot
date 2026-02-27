import type Database from 'better-sqlite3';
import type {
  AgentSessionCompleteInput,
  AgentSessionRow,
  AgentSessionStartInput,
  AgentSessionUpdateInput,
  RunMode,
  RunStatus,
  OrchestratorEventInput,
  OrchestratorEventRow,
  RunCompleteInput,
  RunRow,
  RunStartInput,
} from '../types.js';
import { nowIso, parseJson, stringifyJson } from './shared.js';

function randomSuffix(): string {
  return Math.floor(Math.random() * 1_679_616).toString(36).padStart(4, '0');
}

export class OrchestratorRepository {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  startRun(input: RunStartInput): RunRow {
    const runId = input.runId?.trim() || `run-${Date.now().toString(36)}${randomSuffix()}`;
    const existing = this.getRun(runId);
    if (existing) {
      return existing;
    }

    const startedAt = nowIso();
    this.db
      .prepare(`
        INSERT INTO runs(id, feature_slug, mode, command, status, started_at, completed_at, metadata)
        VALUES(?, ?, ?, ?, 'active', ?, '', ?)
      `)
      .run(
        runId,
        input.feature?.trim() ?? '',
        input.mode ?? 'team',
        input.command?.trim() ?? '',
        startedAt,
        stringifyJson(input.metadata ?? {}),
      );

    return this.getRun(runId)!;
  }

  getRun(runId: string): RunRow | undefined {
    return this.db.prepare('SELECT * FROM runs WHERE id = ?').get(runId) as RunRow | undefined;
  }

  getActiveRun(feature?: string, mode?: 'solo' | 'team'): RunRow | undefined {
    const conditions = ["status = 'active'"];
    const params: unknown[] = [];

    if (feature?.trim()) {
      conditions.push('feature_slug = ?');
      params.push(feature.trim());
    }

    if (mode) {
      conditions.push('mode = ?');
      params.push(mode);
    }

    const where = conditions.join(' AND ');
    return this.db
      .prepare(`SELECT * FROM runs WHERE ${where} ORDER BY started_at DESC LIMIT 1`)
      .get(...params) as RunRow | undefined;
  }

  listRuns(input: {
    feature?: string;
    mode?: RunMode;
    status?: RunStatus;
    limit?: number;
  } = {}): RunRow[] {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (input.feature?.trim()) {
      conditions.push('feature_slug = ?');
      params.push(input.feature.trim());
    }

    if (input.mode) {
      conditions.push('mode = ?');
      params.push(input.mode);
    }

    if (input.status) {
      conditions.push('status = ?');
      params.push(input.status);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const boundedLimit = Math.max(1, Math.min(input.limit ?? 20, 200));

    return this.db
      .prepare(`SELECT * FROM runs ${where} ORDER BY started_at DESC LIMIT ?`)
      .all(...params, boundedLimit) as RunRow[];
  }

  completeRun(input: RunCompleteInput): RunRow {
    const run = this.getRun(input.runId);
    if (!run) {
      throw new Error(`Run not found: ${input.runId}`);
    }

    const nextStatus = input.status ?? 'completed';
    const mergedMetadata = input.metadata
      ? stringifyJson({
          ...parseJson<Record<string, unknown>>(run.metadata, {}),
          ...input.metadata,
        })
      : run.metadata;

    this.db
      .prepare(`
        UPDATE runs
           SET status = ?,
               completed_at = ?,
               metadata = ?
         WHERE id = ?
      `)
      .run(nextStatus, nowIso(), mergedMetadata, input.runId);

    return this.getRun(input.runId)!;
  }

  startAgentSession(input: AgentSessionStartInput): AgentSessionRow {
    if (!this.getRun(input.runId)) {
      throw new Error(`Run not found: ${input.runId}`);
    }

    const ts = nowIso();
    const sessionId = `as-${input.runId}-${Date.now().toString(36)}${randomSuffix()}`;
    const state = input.state ?? 'queued';

    this.db
      .prepare(`
        INSERT INTO agent_sessions(
          id, run_id, agent_name, capability, task_id, parent_agent, state, turns,
          started_at, last_activity_at, completed_at, metadata
        ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?)
      `)
      .run(
        sessionId,
        input.runId,
        input.agentName,
        input.capability ?? '',
        input.taskId ?? '',
        input.parentAgent ?? '',
        state,
        Math.max(0, input.turns ?? 0),
        ts,
        ts,
        stringifyJson(input.metadata ?? {}),
      );

    return this.getAgentSession(sessionId)!;
  }

  getAgentSession(sessionId: string): AgentSessionRow | undefined {
    return this.db
      .prepare('SELECT * FROM agent_sessions WHERE id = ?')
      .get(sessionId) as AgentSessionRow | undefined;
  }

  listAgentSessions(runId: string): AgentSessionRow[] {
    return this.db
      .prepare('SELECT * FROM agent_sessions WHERE run_id = ? ORDER BY started_at ASC, id ASC')
      .all(runId) as AgentSessionRow[];
  }

  updateAgentSession(input: AgentSessionUpdateInput): AgentSessionRow {
    const session = this.getAgentSession(input.sessionId);
    if (!session) {
      throw new Error(`Agent session not found: ${input.sessionId}`);
    }

    const nextState = input.state ?? session.state;
    const nextTurns = Math.max(0, session.turns + (input.turnsDelta ?? 0));
    const nextMetadata = input.metadata
      ? stringifyJson({
          ...parseJson<Record<string, unknown>>(session.metadata, {}),
          ...input.metadata,
        })
      : session.metadata;

    const shouldComplete = nextState === 'done' || nextState === 'failed' || nextState === 'cancelled';
    const completedAt = input.completedAt ?? (shouldComplete ? (session.completed_at || nowIso()) : session.completed_at);

    this.db
      .prepare(`
        UPDATE agent_sessions
           SET state = ?,
               turns = ?,
               last_activity_at = ?,
               completed_at = ?,
               metadata = ?
         WHERE id = ?
      `)
      .run(nextState, nextTurns, nowIso(), completedAt, nextMetadata, input.sessionId);

    return this.getAgentSession(input.sessionId)!;
  }

  completeAgentSession(input: AgentSessionCompleteInput): AgentSessionRow {
    return this.updateAgentSession({
      sessionId: input.sessionId,
      state: input.state ?? 'done',
      metadata: input.metadata,
      completedAt: nowIso(),
    });
  }

  logEvent(input: OrchestratorEventInput): OrchestratorEventRow {
    if (!this.getRun(input.runId)) {
      throw new Error(`Run not found: ${input.runId}`);
    }

    const result = this.db
      .prepare(`
        INSERT INTO orchestrator_events(run_id, session_id, agent_name, event_type, level, data, created_at)
        VALUES(?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        input.runId,
        input.sessionId ?? '',
        input.agentName ?? '',
        input.eventType,
        input.level ?? 'info',
        stringifyJson(input.data ?? {}),
        nowIso(),
      );

    return this.db
      .prepare('SELECT * FROM orchestrator_events WHERE id = ?')
      .get(result.lastInsertRowid) as OrchestratorEventRow;
  }

  listEvents(runId: string, limit: number = 200): OrchestratorEventRow[] {
    const boundedLimit = Math.max(1, Math.min(limit, 2000));
    return this.db
      .prepare('SELECT * FROM orchestrator_events WHERE run_id = ? ORDER BY id DESC LIMIT ?')
      .all(runId, boundedLimit) as OrchestratorEventRow[];
  }
}

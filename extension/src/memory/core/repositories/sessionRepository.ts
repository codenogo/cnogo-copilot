import type Database from 'better-sqlite3';
import type {
  SessionSetupInput,
  WorktreeItemRow,
  WorktreeSessionRow,
  WorktreeSessionStatus,
} from '../types.js';
import { nowIso, parseJson, stringifyJson } from './shared.js';

export class SessionRepository {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  create(input: SessionSetupInput): WorktreeSessionRow {
    const ts = nowIso();
    const sessionId = `session-${input.runId}`;
    const mergeOrder = input.tasks
      .slice()
      .sort((a, b) => a.mergeOrder - b.mergeOrder)
      .map((task) => task.issueId);

    const tx = this.db.transaction(() => {
      this.db
        .prepare(`
          INSERT INTO worktree_sessions(
            id, run_id, feature_slug, base_branch, base_commit, target_branch,
            merge_order, status, created_at, updated_at
          ) VALUES(?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
          ON CONFLICT(run_id) DO UPDATE SET
            feature_slug = excluded.feature_slug,
            base_branch = excluded.base_branch,
            base_commit = excluded.base_commit,
            target_branch = excluded.target_branch,
            merge_order = excluded.merge_order,
            status = 'active',
            updated_at = excluded.updated_at,
            merged_index = -1,
            conflict_index = -1,
            conflict_files = '[]',
            resolved_tier = 0,
            cleaned_at = ''
        `)
        .run(
          sessionId,
          input.runId,
          input.feature,
          input.baseBranch ?? 'HEAD',
          input.baseCommit ?? '',
          input.targetBranch ?? 'HEAD',
          stringifyJson(mergeOrder),
          ts,
          ts,
        );

      this.db.prepare('DELETE FROM worktree_items WHERE session_id = ?').run(sessionId);
      const itemInsert = this.db.prepare(`
        INSERT INTO worktree_items(
          session_id, issue_id, branch, worktree_path, merge_order, status,
          created_at, updated_at
        ) VALUES(?, ?, ?, ?, ?, 'pending', ?, ?)
      `);

      for (const task of input.tasks) {
        itemInsert.run(sessionId, task.issueId, task.branch, task.worktreePath, task.mergeOrder, ts, ts);
      }

      this.logEvent(sessionId, 'session_setup', {
        runId: input.runId,
        feature: input.feature,
        tasks: input.tasks.length,
      });
    });

    tx();
    return this.getByRunId(input.runId)!;
  }

  getByRunId(runId: string): WorktreeSessionRow | undefined {
    return this.db.prepare('SELECT * FROM worktree_sessions WHERE run_id = ?').get(runId) as WorktreeSessionRow | undefined;
  }

  getItems(sessionId: string): WorktreeItemRow[] {
    return this.db
      .prepare('SELECT * FROM worktree_items WHERE session_id = ? ORDER BY merge_order ASC, id ASC')
      .all(sessionId) as WorktreeItemRow[];
  }

  getActiveSessions(): WorktreeSessionRow[] {
    return this.db
      .prepare("SELECT * FROM worktree_sessions WHERE status IN ('active', 'conflict') ORDER BY updated_at DESC")
      .all() as WorktreeSessionRow[];
  }

  getReconcileCandidates(input: { feature?: string } = {}): WorktreeSessionRow[] {
    const conditions = ["status IN ('active', 'conflict', 'merged', 'cleaned')"];
    const params: unknown[] = [];
    if (input.feature?.trim()) {
      conditions.push('feature_slug = ?');
      params.push(input.feature.trim());
    }

    return this.db
      .prepare(`SELECT * FROM worktree_sessions WHERE ${conditions.join(' AND ')} ORDER BY updated_at DESC`)
      .all(...params) as WorktreeSessionRow[];
  }

  updateStatus(
    sessionId: string,
    status: WorktreeSessionStatus,
    options: {
      mergedIndex?: number;
      conflictIndex?: number;
      conflictFiles?: string[];
      resolvedTier?: number;
      cleanedAt?: string;
    } = {},
  ): void {
    const session = this.db.prepare('SELECT * FROM worktree_sessions WHERE id = ?').get(sessionId) as WorktreeSessionRow | undefined;
    if (!session) {
      throw new Error(`Session not found: ${sessionId}`);
    }

    this.db
      .prepare(`
        UPDATE worktree_sessions
           SET status = ?,
               updated_at = ?,
               merged_index = ?,
               conflict_index = ?,
               conflict_files = ?,
               resolved_tier = ?,
               cleaned_at = ?
         WHERE id = ?
      `)
      .run(
        status,
        nowIso(),
        options.mergedIndex ?? session.merged_index,
        options.conflictIndex ?? session.conflict_index,
        stringifyJson(options.conflictFiles ?? parseJson<string[]>(session.conflict_files, [])),
        options.resolvedTier ?? session.resolved_tier,
        options.cleanedAt ?? session.cleaned_at,
        sessionId,
      );
  }

  updateItem(
    itemId: number,
    patch: {
      status?: WorktreeItemRow['status'];
      mergedAt?: string;
      conflictFiles?: string[];
      resolvedTier?: number;
    },
  ): void {
    const item = this.db.prepare('SELECT * FROM worktree_items WHERE id = ?').get(itemId) as WorktreeItemRow | undefined;
    if (!item) {
      throw new Error(`Worktree item not found: ${itemId}`);
    }

    this.db
      .prepare(`
        UPDATE worktree_items
           SET status = ?,
               merged_at = ?,
               conflict_files = ?,
               resolved_tier = ?,
               updated_at = ?
         WHERE id = ?
      `)
      .run(
        patch.status ?? item.status,
        patch.mergedAt ?? item.merged_at,
        stringifyJson(patch.conflictFiles ?? parseJson<string[]>(item.conflict_files, [])),
        patch.resolvedTier ?? item.resolved_tier,
        nowIso(),
        itemId,
      );
  }

  logEvent(sessionId: string, eventType: string, data: Record<string, unknown>): void {
    this.db
      .prepare('INSERT INTO worktree_events(session_id, event_type, data, created_at) VALUES(?, ?, ?, ?)')
      .run(sessionId, eventType, stringifyJson(data), nowIso());
  }

  listEvents(sessionId: string): Array<{ id: number; event_type: string; data: string; created_at: string }> {
    return this.db
      .prepare('SELECT id, event_type, data, created_at FROM worktree_events WHERE session_id = ? ORDER BY id ASC')
      .all(sessionId) as Array<{ id: number; event_type: string; data: string; created_at: string }>;
  }
}

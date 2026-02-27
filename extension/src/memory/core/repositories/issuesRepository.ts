import type Database from 'better-sqlite3';
import type { CreateIssueInput, ListIssuesInput, MemoryIssueRow, UpdateIssueInput } from '../types.js';
import { nowIso, stringifyJson } from './shared.js';

interface ListIssueFilters extends ListIssuesInput {
  includeClosed?: boolean;
}

export class IssuesRepository {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  exists(id: string): boolean {
    const row = this.db.prepare('SELECT 1 as ok FROM issues WHERE id = ?').get(id) as { ok: number } | undefined;
    return !!row;
  }

  findById(id: string): MemoryIssueRow | undefined {
    return this.db.prepare('SELECT * FROM issues WHERE id = ?').get(id) as MemoryIssueRow | undefined;
  }

  list(filters: ListIssueFilters = {}): MemoryIssueRow[] {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (filters.feature) {
      clauses.push('feature_slug = ?');
      params.push(filters.feature);
    }
    if (filters.status) {
      clauses.push('status = ?');
      params.push(filters.status);
    }
    if (filters.state) {
      clauses.push('state = ?');
      params.push(filters.state);
    }
    if (filters.type) {
      clauses.push('issue_type = ?');
      params.push(filters.type);
    }
    if (filters.assignee) {
      clauses.push('assignee = ?');
      params.push(filters.assignee);
    }
    if (filters.ownerActor) {
      clauses.push('owner_actor = ?');
      params.push(filters.ownerActor);
    }
    if (!filters.includeClosed && filters.status !== 'closed') {
      clauses.push("status != 'closed'");
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = Math.max(1, Math.min(filters.limit ?? 50, 500));

    return this.db
      .prepare(`SELECT * FROM issues ${where} ORDER BY updated_at DESC LIMIT ?`)
      .all(...params, limit) as MemoryIssueRow[];
  }

  listAll(): MemoryIssueRow[] {
    return this.db.prepare('SELECT * FROM issues ORDER BY created_at ASC').all() as MemoryIssueRow[];
  }

  create(id: string, input: CreateIssueInput): MemoryIssueRow {
    const ts = nowIso();
    const issueType = input.issueType ?? 'task';
    const state = issueType === 'plan' || issueType === 'epic' ? 'open' : 'open';
    const status: 'open' | 'in_progress' | 'closed' = 'open';

    this.db
      .prepare(`
        INSERT INTO issues(
          id, content_hash, title, description, status, state, issue_type, priority,
          assignee, owner_actor, feature_slug, plan_number, phase, close_reason,
          metadata, created_at, updated_at, closed_at
        ) VALUES (?, '', ?, ?, ?, ?, ?, ?, '', '', ?, ?, ?, '', ?, ?, ?, '')
      `)
      .run(
        id,
        input.title,
        input.description ?? '',
        status,
        state,
        issueType,
        Math.max(0, Math.min(input.priority ?? 2, 4)),
        input.feature ?? '',
        input.planNumber ?? '',
        input.phase ?? 'discuss',
        stringifyJson(input.metadata ?? {}),
        ts,
        ts,
      );

    return this.findById(id)!;
  }

  update(input: UpdateIssueInput): MemoryIssueRow {
    const existing = this.findById(input.id);
    if (!existing) {
      throw new Error(`Issue not found: ${input.id}`);
    }

    const mergedMetadata = input.metadata
      ? stringifyJson({ ...JSON.parse(existing.metadata || '{}'), ...input.metadata })
      : existing.metadata;

    const next = {
      ...existing,
      title: input.title ?? existing.title,
      description: input.description ?? existing.description,
      priority: input.priority ?? existing.priority,
      assignee: input.assignee ?? existing.assignee,
      owner_actor: input.ownerActor ?? existing.owner_actor,
      status: input.status ?? existing.status,
      state: input.state ?? existing.state,
      phase: input.phase ?? existing.phase,
      metadata: mergedMetadata,
      updated_at: nowIso(),
      close_reason: existing.close_reason,
      closed_at: existing.closed_at,
    } as const;

    this.db
      .prepare(`
        UPDATE issues
           SET title = ?,
               description = ?,
               priority = ?,
               assignee = ?,
               owner_actor = ?,
               status = ?,
               state = ?,
               phase = ?,
               metadata = ?,
               updated_at = ?,
               close_reason = ?,
               closed_at = ?
         WHERE id = ?
      `)
      .run(
        next.title,
        next.description,
        next.priority,
        next.assignee,
        next.owner_actor,
        next.status,
        next.state,
        next.phase,
        next.metadata,
        next.updated_at,
        next.close_reason,
        next.closed_at,
        input.id,
      );

    return this.findById(input.id)!;
  }

  markClosed(id: string, reason: string): MemoryIssueRow {
    const existing = this.findById(id);
    if (!existing) {
      throw new Error(`Issue not found: ${id}`);
    }
    const ts = nowIso();
    this.db
      .prepare(`
        UPDATE issues
           SET status = 'closed',
               state = 'closed',
               close_reason = ?,
               closed_at = ?,
               updated_at = ?
         WHERE id = ?
      `)
      .run(reason, ts, ts, id);
    return this.findById(id)!;
  }

  claimOpen(id: string, actor: string): MemoryIssueRow | null {
    const ts = nowIso();
    const result = this.db
      .prepare(`
        UPDATE issues
           SET state = 'in_progress',
               status = 'in_progress',
               assignee = ?,
               owner_actor = ?,
               updated_at = ?
         WHERE id = ?
           AND status != 'closed'
           AND state = 'open'
      `)
      .run(actor, actor, ts, id);

    if (result.changes < 1) {
      return null;
    }

    return this.findById(id)!;
  }

  incrementChildCounter(parentId: string): number {
    const existing = this.db
      .prepare('SELECT next_child FROM child_counters WHERE parent_id = ?')
      .get(parentId) as { next_child: number } | undefined;

    if (!existing) {
      this.db.prepare('INSERT INTO child_counters(parent_id, next_child) VALUES(?, 2)').run(parentId);
      return 1;
    }

    this.db.prepare('UPDATE child_counters SET next_child = ? WHERE parent_id = ?').run(existing.next_child + 1, parentId);
    return existing.next_child;
  }

  stats(): Record<string, number> {
    const total = this.db.prepare('SELECT COUNT(*) as value FROM issues').get() as { value: number };
    const open = this.db.prepare("SELECT COUNT(*) as value FROM issues WHERE status = 'open'").get() as { value: number };
    const inProgress = this.db.prepare("SELECT COUNT(*) as value FROM issues WHERE status = 'in_progress'").get() as { value: number };
    const closed = this.db.prepare("SELECT COUNT(*) as value FROM issues WHERE status = 'closed'").get() as { value: number };
    return {
      total: total.value,
      open: open.value,
      in_progress: inProgress.value,
      closed: closed.value,
    };
  }
}

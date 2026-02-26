import type Database from 'better-sqlite3';
import type { EventRow } from '../types.js';
import { nowIso, stringifyJson } from './shared.js';

export class EventRepository {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  log(issueId: string, eventType: string, actor: string, data: Record<string, unknown> = {}): void {
    this.db
      .prepare(`
        INSERT INTO events(issue_id, event_type, actor, data, created_at)
        VALUES(?, ?, ?, ?, ?)
      `)
      .run(issueId, eventType, actor, stringifyJson(data), nowIso());
  }

  list(issueId: string, limit: number = 100): EventRow[] {
    return this.db
      .prepare('SELECT * FROM events WHERE issue_id = ? ORDER BY id DESC LIMIT ?')
      .all(issueId, Math.max(1, Math.min(limit, 500))) as EventRow[];
  }

  listAll(): EventRow[] {
    return this.db.prepare('SELECT * FROM events ORDER BY id ASC').all() as EventRow[];
  }
}

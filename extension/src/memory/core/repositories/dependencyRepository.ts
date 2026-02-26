import type Database from 'better-sqlite3';
import type { DependencyRow, DependencyType } from '../types.js';
import { nowIso } from './shared.js';

export class DependencyRepository {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  list(): DependencyRow[] {
    return this.db.prepare('SELECT * FROM dependencies ORDER BY created_at ASC').all() as DependencyRow[];
  }

  listForIssue(issueId: string): DependencyRow[] {
    return this.db.prepare('SELECT * FROM dependencies WHERE issue_id = ? ORDER BY created_at ASC').all(issueId) as DependencyRow[];
  }

  listBlockedBy(issueId: string): DependencyRow[] {
    return this.db.prepare('SELECT * FROM dependencies WHERE depends_on_id = ? ORDER BY created_at ASC').all(issueId) as DependencyRow[];
  }

  add(issueId: string, dependsOnId: string, depType: DependencyType = 'blocks'): void {
    this.db
      .prepare(`
        INSERT OR IGNORE INTO dependencies(issue_id, depends_on_id, dep_type, created_at)
        VALUES(?, ?, ?, ?)
      `)
      .run(issueId, dependsOnId, depType, nowIso());
  }

  remove(issueId: string, dependsOnId: string): void {
    this.db.prepare('DELETE FROM dependencies WHERE issue_id = ? AND depends_on_id = ?').run(issueId, dependsOnId);
  }

  removeByIssue(issueId: string): void {
    this.db.prepare('DELETE FROM dependencies WHERE issue_id = ? OR depends_on_id = ?').run(issueId, issueId);
  }
}

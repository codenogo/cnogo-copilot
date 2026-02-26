import type Database from 'better-sqlite3';
import type { LabelRow } from '../types.js';

export class LabelRepository {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  add(issueId: string, label: string): void {
    if (!label.trim()) return;
    this.db.prepare('INSERT OR IGNORE INTO labels(issue_id, label) VALUES(?, ?)').run(issueId, label.trim());
  }

  replace(issueId: string, labels: string[]): void {
    this.db.prepare('DELETE FROM labels WHERE issue_id = ?').run(issueId);
    for (const label of labels) {
      this.add(issueId, label);
    }
  }

  list(issueId: string): string[] {
    const rows = this.db.prepare('SELECT label FROM labels WHERE issue_id = ? ORDER BY label ASC').all(issueId) as Array<{ label: string }>;
    return rows.map((row) => row.label);
  }

  listAll(): LabelRow[] {
    return this.db.prepare('SELECT issue_id, label FROM labels ORDER BY issue_id ASC, label ASC').all() as LabelRow[];
  }
}

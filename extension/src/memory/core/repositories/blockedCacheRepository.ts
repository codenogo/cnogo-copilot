import type Database from 'better-sqlite3';

export class BlockedCacheRepository {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  replace(issueIds: string[]): void {
    const insert = this.db.prepare('INSERT OR IGNORE INTO blocked_cache(issue_id) VALUES(?)');
    const tx = this.db.transaction((ids: string[]) => {
      this.db.prepare('DELETE FROM blocked_cache').run();
      for (const id of ids) {
        insert.run(id);
      }
    });
    tx(issueIds);
  }

  list(): string[] {
    const rows = this.db.prepare('SELECT issue_id FROM blocked_cache ORDER BY issue_id ASC').all() as Array<{ issue_id: string }>;
    return rows.map((row) => row.issue_id);
  }
}

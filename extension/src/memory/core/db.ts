import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { applySchema } from './schema.js';

export interface MemoryDbOptions {
  workspaceRoot: string;
  dbPath?: string;
}

export interface MemoryDbHealth {
  dbPath: string;
  journalMode: string;
  foreignKeys: number;
  integrity: string;
  schemaVersion: string;
}

export class MemoryDb {
  private readonly db: Database.Database;
  private readonly dbPath: string;

  constructor(options: MemoryDbOptions) {
    const cnogoDir = path.join(options.workspaceRoot, '.cnogo');
    fs.mkdirSync(cnogoDir, { recursive: true });

    this.dbPath = options.dbPath ?? path.join(cnogoDir, 'memory.db');
    this.db = new Database(this.dbPath);
    this.bootstrap();
  }

  private bootstrap(): void {
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.db.pragma('busy_timeout = 5000');
    this.db.pragma('synchronous = NORMAL');
    applySchema(this.db);
  }

  get connection(): Database.Database {
    return this.db;
  }

  get path(): string {
    return this.dbPath;
  }

  close(): void {
    this.db.close();
  }

  health(): MemoryDbHealth {
    const journalMode = this.db.pragma('journal_mode', { simple: true }) as string;
    const foreignKeys = this.db.pragma('foreign_keys', { simple: true }) as number;
    const integrityRow = this.db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
    const schemaRow = this.db.prepare(`SELECT value FROM schema_info WHERE key = 'version'`).get() as { value?: string } | undefined;

    return {
      dbPath: this.dbPath,
      journalMode,
      foreignKeys,
      integrity: integrityRow?.integrity_check ?? 'unknown',
      schemaVersion: schemaRow?.value ?? 'unknown',
    };
  }
}

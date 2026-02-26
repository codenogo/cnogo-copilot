import type Database from 'better-sqlite3';
import type { FeaturePhaseRow, WorkflowPhase } from '../types.js';
import { nowIso } from './shared.js';

export class FeaturePhaseRepository {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  get(feature: string): FeaturePhaseRow | undefined {
    return this.db.prepare('SELECT * FROM feature_phases WHERE feature_slug = ?').get(feature) as FeaturePhaseRow | undefined;
  }

  set(feature: string, phase: Exclude<WorkflowPhase, 'idle'>): FeaturePhaseRow {
    const ts = nowIso();
    this.db
      .prepare(`
        INSERT INTO feature_phases(feature_slug, phase, updated_at)
        VALUES(?, ?, ?)
        ON CONFLICT(feature_slug) DO UPDATE SET phase = excluded.phase, updated_at = excluded.updated_at
      `)
      .run(feature, phase, ts);
    return this.get(feature)!;
  }
}

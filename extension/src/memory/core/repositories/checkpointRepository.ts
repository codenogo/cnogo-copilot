import type Database from 'better-sqlite3';
import type {
  CheckpointQueryInput,
  CheckpointStoreInput,
  RecoveryCheckpointRow,
  RecoveryCheckpointType,
} from '../types.js';
import { nowIso, stringifyJson } from './shared.js';

function normalizeType(value: RecoveryCheckpointType | undefined): RecoveryCheckpointType {
  if (value === 'resume' || value === 'manual') {
    return value;
  }
  return 'transition';
}

export class CheckpointRepository {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  create(input: CheckpointStoreInput): RecoveryCheckpointRow {
    if (!input.step?.trim()) {
      throw new Error('checkpoint step is required');
    }

    const runId = input.runId?.trim() ?? '';
    const feature = input.feature?.trim() ?? '';
    const command = input.command?.trim() ?? '';
    const step = input.step.trim();
    const checkpointType = normalizeType(input.type);
    const payload = stringifyJson(input.payload ?? {});
    const createdAt = nowIso();

    const result = this.db
      .prepare(`
        INSERT INTO run_checkpoints(
          run_id, feature_slug, command, step, checkpoint_type, payload, created_at
        ) VALUES(?, ?, ?, ?, ?, ?, ?)
      `)
      .run(runId, feature, command, step, checkpointType, payload, createdAt);

    return this.db
      .prepare('SELECT * FROM run_checkpoints WHERE id = ?')
      .get(result.lastInsertRowid) as RecoveryCheckpointRow;
  }

  latest(input: CheckpointQueryInput = {}): RecoveryCheckpointRow | undefined {
    if (input.runId?.trim()) {
      return this.db
        .prepare('SELECT * FROM run_checkpoints WHERE run_id = ? ORDER BY id DESC LIMIT 1')
        .get(input.runId.trim()) as RecoveryCheckpointRow | undefined;
    }

    if (input.feature?.trim()) {
      return this.db
        .prepare('SELECT * FROM run_checkpoints WHERE feature_slug = ? ORDER BY id DESC LIMIT 1')
        .get(input.feature.trim()) as RecoveryCheckpointRow | undefined;
    }

    return this.db
      .prepare('SELECT * FROM run_checkpoints ORDER BY id DESC LIMIT 1')
      .get() as RecoveryCheckpointRow | undefined;
  }

  listRecent(limit: number = 20, input: CheckpointQueryInput = {}): RecoveryCheckpointRow[] {
    const boundedLimit = Math.max(1, Math.min(limit, 500));
    if (input.runId?.trim()) {
      return this.db
        .prepare('SELECT * FROM run_checkpoints WHERE run_id = ? ORDER BY id DESC LIMIT ?')
        .all(input.runId.trim(), boundedLimit) as RecoveryCheckpointRow[];
    }
    if (input.feature?.trim()) {
      return this.db
        .prepare('SELECT * FROM run_checkpoints WHERE feature_slug = ? ORDER BY id DESC LIMIT ?')
        .all(input.feature.trim(), boundedLimit) as RecoveryCheckpointRow[];
    }
    return this.db
      .prepare('SELECT * FROM run_checkpoints ORDER BY id DESC LIMIT ?')
      .all(boundedLimit) as RecoveryCheckpointRow[];
  }
}

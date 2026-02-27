import type Database from 'better-sqlite3';
import type { CheckpointQueryInput, CheckpointStoreInput, RecoveryCheckpointRow } from '../types.js';
export declare class CheckpointRepository {
    private readonly db;
    constructor(db: Database.Database);
    create(input: CheckpointStoreInput): RecoveryCheckpointRow;
    latest(input?: CheckpointQueryInput): RecoveryCheckpointRow | undefined;
    listRecent(limit?: number, input?: CheckpointQueryInput): RecoveryCheckpointRow[];
}

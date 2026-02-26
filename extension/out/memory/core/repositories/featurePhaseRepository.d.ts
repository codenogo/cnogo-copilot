import type Database from 'better-sqlite3';
import type { FeaturePhaseRow, WorkflowPhase } from '../types.js';
export declare class FeaturePhaseRepository {
    private readonly db;
    constructor(db: Database.Database);
    get(feature: string): FeaturePhaseRow | undefined;
    set(feature: string, phase: Exclude<WorkflowPhase, 'idle'>): FeaturePhaseRow;
}

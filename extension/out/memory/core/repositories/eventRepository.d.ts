import type Database from 'better-sqlite3';
import type { EventRow } from '../types.js';
export declare class EventRepository {
    private readonly db;
    constructor(db: Database.Database);
    log(issueId: string, eventType: string, actor: string, data?: Record<string, unknown>): void;
    list(issueId: string, limit?: number): EventRow[];
    listAll(): EventRow[];
}

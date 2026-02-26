import type Database from 'better-sqlite3';
import type { LabelRow } from '../types.js';
export declare class LabelRepository {
    private readonly db;
    constructor(db: Database.Database);
    add(issueId: string, label: string): void;
    replace(issueId: string, labels: string[]): void;
    list(issueId: string): string[];
    listAll(): LabelRow[];
}

import type Database from 'better-sqlite3';
import type { DependencyRow, DependencyType } from '../types.js';
export declare class DependencyRepository {
    private readonly db;
    constructor(db: Database.Database);
    list(): DependencyRow[];
    listForIssue(issueId: string): DependencyRow[];
    listBlockedBy(issueId: string): DependencyRow[];
    add(issueId: string, dependsOnId: string, depType?: DependencyType): void;
    remove(issueId: string, dependsOnId: string): void;
    removeByIssue(issueId: string): void;
}

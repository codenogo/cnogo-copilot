import type Database from 'better-sqlite3';
import type { CreateIssueInput, ListIssuesInput, MemoryIssueRow, UpdateIssueInput } from '../types.js';
interface ListIssueFilters extends ListIssuesInput {
    includeClosed?: boolean;
}
export declare class IssuesRepository {
    private readonly db;
    constructor(db: Database.Database);
    exists(id: string): boolean;
    findById(id: string): MemoryIssueRow | undefined;
    list(filters?: ListIssueFilters): MemoryIssueRow[];
    listAll(): MemoryIssueRow[];
    create(id: string, input: CreateIssueInput): MemoryIssueRow;
    update(input: UpdateIssueInput): MemoryIssueRow;
    markClosed(id: string, reason: string): MemoryIssueRow;
    claimOpen(id: string, actor: string): MemoryIssueRow | null;
    incrementChildCounter(parentId: string): number;
    stats(): Record<string, number>;
}
export {};

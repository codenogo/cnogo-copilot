import type Database from 'better-sqlite3';
export declare class BlockedCacheRepository {
    private readonly db;
    constructor(db: Database.Database);
    replace(issueIds: string[]): void;
    list(): string[];
}

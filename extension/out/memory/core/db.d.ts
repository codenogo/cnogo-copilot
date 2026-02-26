import Database from 'better-sqlite3';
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
export declare class MemoryDb {
    private readonly db;
    private readonly dbPath;
    constructor(options: MemoryDbOptions);
    private bootstrap;
    get connection(): Database.Database;
    get path(): string;
    close(): void;
    health(): MemoryDbHealth;
}

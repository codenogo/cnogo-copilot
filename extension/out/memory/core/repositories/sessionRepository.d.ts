import type Database from 'better-sqlite3';
import type { SessionSetupInput, WorktreeItemRow, WorktreeSessionRow, WorktreeSessionStatus } from '../types.js';
export declare class SessionRepository {
    private readonly db;
    constructor(db: Database.Database);
    create(input: SessionSetupInput): WorktreeSessionRow;
    getByRunId(runId: string): WorktreeSessionRow | undefined;
    getItems(sessionId: string): WorktreeItemRow[];
    getActiveSessions(): WorktreeSessionRow[];
    getReconcileCandidates(input?: {
        feature?: string;
    }): WorktreeSessionRow[];
    updateStatus(sessionId: string, status: WorktreeSessionStatus, options?: {
        mergedIndex?: number;
        conflictIndex?: number;
        conflictFiles?: string[];
        resolvedTier?: number;
        cleanedAt?: string;
    }): void;
    updateItem(itemId: number, patch: {
        status?: WorktreeItemRow['status'];
        mergedAt?: string;
        conflictFiles?: string[];
        resolvedTier?: number;
    }): void;
    logEvent(sessionId: string, eventType: string, data: Record<string, unknown>): void;
    listEvents(sessionId: string): Array<{
        id: number;
        event_type: string;
        data: string;
        created_at: string;
    }>;
}

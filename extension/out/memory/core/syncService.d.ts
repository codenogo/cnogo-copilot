import type Database from 'better-sqlite3';
import { ExportInput, ImportInput } from './types.js';
import { IssuesRepository } from './repositories/issuesRepository.js';
import { DependencyRepository } from './repositories/dependencyRepository.js';
import { EventRepository } from './repositories/eventRepository.js';
import { LabelRepository } from './repositories/labelRepository.js';
export declare class SyncService {
    private readonly workspaceRoot;
    private readonly db;
    private readonly issuesRepo;
    private readonly dependencyRepo;
    private readonly eventRepo;
    private readonly labelRepo;
    private readonly rebuildDerivedState;
    constructor(workspaceRoot: string, db: Database.Database, issuesRepo: IssuesRepository, dependencyRepo: DependencyRepository, eventRepo: EventRepository, labelRepo: LabelRepository, rebuildDerivedState: () => void);
    exportJsonl(input?: ExportInput): Record<string, unknown>;
    importJsonl(input?: ImportInput): Record<string, unknown>;
    sync(input?: ExportInput): Record<string, unknown>;
    private collectExportRows;
    private upsertImportedRow;
    private rebuildChildCountersFromIssues;
}

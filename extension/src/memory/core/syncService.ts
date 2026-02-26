import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type Database from 'better-sqlite3';
import { ExportInput, ImportInput } from './types.js';
import { IssuesRepository } from './repositories/issuesRepository.js';
import { DependencyRepository } from './repositories/dependencyRepository.js';
import { EventRepository } from './repositories/eventRepository.js';
import { LabelRepository } from './repositories/labelRepository.js';

const DEFAULT_EXPORT_PATH = '.cnogo/issues.jsonl';

export class SyncService {
  private readonly workspaceRoot: string;
  private readonly db: Database.Database;
  private readonly issuesRepo: IssuesRepository;
  private readonly dependencyRepo: DependencyRepository;
  private readonly eventRepo: EventRepository;
  private readonly labelRepo: LabelRepository;
  private readonly rebuildDerivedState: () => void;

  constructor(
    workspaceRoot: string,
    db: Database.Database,
    issuesRepo: IssuesRepository,
    dependencyRepo: DependencyRepository,
    eventRepo: EventRepository,
    labelRepo: LabelRepository,
    rebuildDerivedState: () => void,
  ) {
    this.workspaceRoot = workspaceRoot;
    this.db = db;
    this.issuesRepo = issuesRepo;
    this.dependencyRepo = dependencyRepo;
    this.eventRepo = eventRepo;
    this.labelRepo = labelRepo;
    this.rebuildDerivedState = rebuildDerivedState;
  }

  exportJsonl(input: ExportInput = {}): Record<string, unknown> {
    const outputPath = input.outputPath
      ? path.resolve(this.workspaceRoot, input.outputPath)
      : path.join(this.workspaceRoot, DEFAULT_EXPORT_PATH);
    const tempPath = `${outputPath}.${process.pid}.tmp`;

    const payload = this.collectExportRows();
    const text = payload.map((row) => JSON.stringify(row)).join('\n');

    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(tempPath, text.length > 0 ? `${text}\n` : '', 'utf-8');
    fs.renameSync(tempPath, outputPath);

    return {
      ok: true,
      outputPath,
      lines: payload.length,
    };
  }

  importJsonl(input: ImportInput = {}): Record<string, unknown> {
    const inputPath = input.inputPath
      ? path.resolve(this.workspaceRoot, input.inputPath)
      : path.join(this.workspaceRoot, DEFAULT_EXPORT_PATH);

    if (!fs.existsSync(inputPath)) {
      throw new Error(`Import file not found: ${inputPath}`);
    }

    const content = fs.readFileSync(inputPath, 'utf-8');
    const lines = content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    let imported = 0;
    const tx = this.db.transaction(() => {
      for (const line of lines) {
        const entry = JSON.parse(line) as { table: string; row: Record<string, unknown> };
        this.upsertImportedRow(entry.table, entry.row);
        imported++;
      }
    });
    tx();

    this.rebuildDerivedState();

    return {
      ok: true,
      inputPath,
      lines: lines.length,
      imported,
    };
  }

  sync(input: ExportInput = {}): Record<string, unknown> {
    const exported = this.exportJsonl(input);
    const outputPath = String(exported.outputPath);

    const relativePath = path.relative(this.workspaceRoot, outputPath) || DEFAULT_EXPORT_PATH;
    const gitAdd = spawnSync('git', ['add', relativePath], {
      cwd: this.workspaceRoot,
      encoding: 'utf-8',
    });

    const gitExitCode = gitAdd.status ?? (gitAdd.error ? 1 : 0);
    if (gitExitCode !== 0) {
      const detail = gitAdd.stderr?.trim() || gitAdd.error?.message || `exit code ${gitExitCode}`;
      throw new Error(`git add failed for ${relativePath}: ${detail}`);
    }

    return {
      ...exported,
      git: {
        exitCode: gitExitCode,
        stdout: gitAdd.stdout?.trim() ?? '',
        stderr: gitAdd.stderr?.trim() ?? '',
        error: gitAdd.error?.message ?? '',
      },
    };
  }

  private collectExportRows(): Array<{ table: string; row: Record<string, unknown> }> {
    const rows: Array<{ table: string; row: Record<string, unknown> }> = [];

    for (const issue of this.issuesRepo.listAll()) {
      rows.push({ table: 'issues', row: issue as unknown as Record<string, unknown> });
    }
    for (const dep of this.dependencyRepo.list()) {
      rows.push({ table: 'dependencies', row: dep as unknown as Record<string, unknown> });
    }
    for (const event of this.eventRepo.listAll()) {
      rows.push({ table: 'events', row: event as unknown as Record<string, unknown> });
    }
    for (const label of this.labelRepo.listAll()) {
      rows.push({ table: 'labels', row: label as unknown as Record<string, unknown> });
    }

    const phases = this.db.prepare('SELECT * FROM feature_phases ORDER BY feature_slug ASC').all() as Record<string, unknown>[];
    for (const row of phases) {
      rows.push({ table: 'feature_phases', row });
    }

    const sessions = this.db.prepare('SELECT * FROM worktree_sessions ORDER BY created_at ASC').all() as Record<string, unknown>[];
    for (const row of sessions) {
      rows.push({ table: 'worktree_sessions', row });
    }

    const items = this.db.prepare('SELECT * FROM worktree_items ORDER BY session_id ASC, merge_order ASC').all() as Record<string, unknown>[];
    for (const row of items) {
      rows.push({ table: 'worktree_items', row });
    }

    const worktreeEvents = this.db.prepare('SELECT * FROM worktree_events ORDER BY id ASC').all() as Record<string, unknown>[];
    for (const row of worktreeEvents) {
      rows.push({ table: 'worktree_events', row });
    }

    return rows;
  }

  private upsertImportedRow(table: string, row: Record<string, unknown>): void {
    switch (table) {
      case 'issues':
        this.db
          .prepare(`
            INSERT INTO issues(
              id, content_hash, title, description, status, state, issue_type, priority,
              assignee, owner_actor, feature_slug, plan_number, phase, close_reason,
              metadata, created_at, updated_at, closed_at
            ) VALUES(
              @id, @content_hash, @title, @description, @status, @state, @issue_type, @priority,
              @assignee, @owner_actor, @feature_slug, @plan_number, @phase, @close_reason,
              @metadata, @created_at, @updated_at, @closed_at
            )
            ON CONFLICT(id) DO UPDATE SET
              content_hash = excluded.content_hash,
              title = excluded.title,
              description = excluded.description,
              status = excluded.status,
              state = excluded.state,
              issue_type = excluded.issue_type,
              priority = excluded.priority,
              assignee = excluded.assignee,
              owner_actor = excluded.owner_actor,
              feature_slug = excluded.feature_slug,
              plan_number = excluded.plan_number,
              phase = excluded.phase,
              close_reason = excluded.close_reason,
              metadata = excluded.metadata,
              created_at = excluded.created_at,
              updated_at = excluded.updated_at,
              closed_at = excluded.closed_at
          `)
          .run(row);
        break;

      case 'dependencies':
        this.db
          .prepare(`
            INSERT INTO dependencies(issue_id, depends_on_id, dep_type, created_at)
            VALUES(@issue_id, @depends_on_id, @dep_type, @created_at)
            ON CONFLICT(issue_id, depends_on_id) DO UPDATE SET
              dep_type = excluded.dep_type,
              created_at = excluded.created_at
          `)
          .run(row);
        break;

      case 'events':
        this.db
          .prepare(`
            INSERT OR IGNORE INTO events(id, issue_id, event_type, actor, data, created_at)
            VALUES(@id, @issue_id, @event_type, @actor, @data, @created_at)
          `)
          .run(row);
        break;

      case 'labels':
        this.db
          .prepare(`
            INSERT INTO labels(issue_id, label)
            VALUES(@issue_id, @label)
            ON CONFLICT(issue_id, label) DO NOTHING
          `)
          .run(row);
        break;

      case 'feature_phases':
        this.db
          .prepare(`
            INSERT INTO feature_phases(feature_slug, phase, updated_at)
            VALUES(@feature_slug, @phase, @updated_at)
            ON CONFLICT(feature_slug) DO UPDATE SET
              phase = excluded.phase,
              updated_at = excluded.updated_at
          `)
          .run(row);
        break;

      case 'worktree_sessions':
        this.db
          .prepare(`
            INSERT INTO worktree_sessions(
              id, run_id, feature_slug, base_branch, target_branch,
              merge_order, status, created_at, updated_at,
              merged_index, conflict_index, conflict_files, resolved_tier, cleaned_at
            ) VALUES(
              @id, @run_id, @feature_slug, @base_branch, @target_branch,
              @merge_order, @status, @created_at, @updated_at,
              @merged_index, @conflict_index, @conflict_files, @resolved_tier, @cleaned_at
            )
            ON CONFLICT(run_id) DO UPDATE SET
              feature_slug = excluded.feature_slug,
              base_branch = excluded.base_branch,
              target_branch = excluded.target_branch,
              merge_order = excluded.merge_order,
              status = excluded.status,
              created_at = excluded.created_at,
              updated_at = excluded.updated_at,
              merged_index = excluded.merged_index,
              conflict_index = excluded.conflict_index,
              conflict_files = excluded.conflict_files,
              resolved_tier = excluded.resolved_tier,
              cleaned_at = excluded.cleaned_at
          `)
          .run(row);
        break;

      case 'worktree_items':
        this.db
          .prepare(`
            INSERT INTO worktree_items(
              id, session_id, issue_id, branch, worktree_path, merge_order,
              status, merged_at, conflict_files, resolved_tier, created_at, updated_at
            ) VALUES(
              @id, @session_id, @issue_id, @branch, @worktree_path, @merge_order,
              @status, @merged_at, @conflict_files, @resolved_tier, @created_at, @updated_at
            )
            ON CONFLICT(session_id, issue_id) DO UPDATE SET
              branch = excluded.branch,
              worktree_path = excluded.worktree_path,
              merge_order = excluded.merge_order,
              status = excluded.status,
              merged_at = excluded.merged_at,
              conflict_files = excluded.conflict_files,
              resolved_tier = excluded.resolved_tier,
              created_at = excluded.created_at,
              updated_at = excluded.updated_at
          `)
          .run(row);
        break;

      case 'worktree_events':
        this.db
          .prepare(`
            INSERT OR IGNORE INTO worktree_events(id, session_id, event_type, data, created_at)
            VALUES(@id, @session_id, @event_type, @data, @created_at)
          `)
          .run(row);
        break;

      default:
        break;
    }
  }
}

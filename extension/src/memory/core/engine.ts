import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { MemoryDb } from './db.js';
import {
  AddDependencyInput,
  CreateIssueInput,
  ExportInput,
  ImportInput,
  ListIssuesInput,
  MemoryIssueRow,
  MemoryIssueState,
  MemoryIssueStatus,
  MemoryIssueType,
  PhaseGetInput,
  PhaseSetInput,
  SessionCleanupInput,
  SessionMergeInput,
  SessionSetupInput,
  SessionStatusInput,
  StalledQueryInput,
  UpdateIssueInput,
} from './types.js';
import { IssuesRepository } from './repositories/issuesRepository.js';
import { DependencyRepository } from './repositories/dependencyRepository.js';
import { EventRepository } from './repositories/eventRepository.js';
import { LabelRepository } from './repositories/labelRepository.js';
import { BlockedCacheRepository } from './repositories/blockedCacheRepository.js';
import { FeaturePhaseRepository } from './repositories/featurePhaseRepository.js';
import { SessionRepository } from './repositories/sessionRepository.js';
import { parseJson, stringifyJson } from './repositories/shared.js';
import { TaskStateManager } from '../../tasks/taskStateManager.js';
import { TaskDependencyEngine } from '../../tasks/taskDependencyEngine.js';
import { SessionService } from './sessionService.js';

interface IssueView {
  id: string;
  title: string;
  description: string;
  issueType: MemoryIssueType;
  status: MemoryIssueStatus;
  state: MemoryIssueState;
  priority: number;
  feature: string;
  planNumber: string;
  phase: string;
  assignee: string;
  ownerActor: string;
  closeReason: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  closedAt: string;
  labels: string[];
  deps: Array<{ issueId: string; dependsOnId: string; depType: string }>;
  blocksIssues: string[];
}

interface SessionStatusView {
  session: {
    id: string;
    runId: string;
    feature: string;
    baseBranch: string;
    targetBranch: string;
    status: string;
    mergeOrder: string[];
    mergedIndex: number;
    conflictIndex: number;
    conflictFiles: string[];
    resolvedTier: number;
    createdAt: string;
    updatedAt: string;
    cleanedAt: string;
  };
  items: Array<{
    id: number;
    issueId: string;
    branch: string;
    worktreePath: string;
    mergeOrder: number;
    status: string;
    mergedAt: string;
    conflictFiles: string[];
    resolvedTier: number;
  }>;
  events: Array<{
    id: number;
    eventType: string;
    data: Record<string, unknown>;
    createdAt: string;
  }>;
}

const DEFAULT_EXPORT_PATH = '.cnogo/issues.jsonl';

function nowIso(): string {
  return new Date().toISOString();
}

function normalizeType(value: unknown): MemoryIssueType | undefined {
  if (!value || typeof value !== 'string') return undefined;
  const valid: MemoryIssueType[] = ['epic', 'plan', 'task', 'subtask', 'bug', 'quick', 'background'];
  return valid.includes(value as MemoryIssueType) ? (value as MemoryIssueType) : undefined;
}

function normalizeStatus(value: unknown): MemoryIssueStatus | undefined {
  if (!value || typeof value !== 'string') return undefined;
  const valid: MemoryIssueStatus[] = ['open', 'in_progress', 'closed'];
  return valid.includes(value as MemoryIssueStatus) ? (value as MemoryIssueStatus) : undefined;
}

function normalizeState(value: unknown): MemoryIssueState | undefined {
  if (!value || typeof value !== 'string') return undefined;
  const valid: MemoryIssueState[] = ['open', 'in_progress', 'done_by_worker', 'verified', 'closed', 'ready_to_close'];
  return valid.includes(value as MemoryIssueState) ? (value as MemoryIssueState) : undefined;
}

export class MemoryEngine {
  private readonly workspaceRoot: string;
  private readonly db: MemoryDb;
  private readonly issuesRepo: IssuesRepository;
  private readonly dependencyRepo: DependencyRepository;
  private readonly eventRepo: EventRepository;
  private readonly labelRepo: LabelRepository;
  private readonly blockedCacheRepo: BlockedCacheRepository;
  private readonly phaseRepo: FeaturePhaseRepository;
  private readonly sessionRepo: SessionRepository;
  private readonly stateManager = new TaskStateManager();
  private readonly dependencyEngine = new TaskDependencyEngine();
  private readonly sessionService: SessionService;

  constructor(workspaceRoot: string) {
    this.workspaceRoot = workspaceRoot;
    this.db = new MemoryDb({ workspaceRoot });
    this.issuesRepo = new IssuesRepository(this.db.connection);
    this.dependencyRepo = new DependencyRepository(this.db.connection);
    this.eventRepo = new EventRepository(this.db.connection);
    this.labelRepo = new LabelRepository(this.db.connection);
    this.blockedCacheRepo = new BlockedCacheRepository(this.db.connection);
    this.phaseRepo = new FeaturePhaseRepository(this.db.connection);
    this.sessionRepo = new SessionRepository(this.db.connection);
    this.sessionService = new SessionService(
      workspaceRoot,
      this.sessionRepo,
      this.issuesRepo,
      this.eventRepo,
      (input) => this.ready(input),
    );
    this.rebuildDerivedState();
  }

  health(): Record<string, unknown> {
    return { ...this.db.health() };
  }

  dispose(): void {
    this.db.close();
  }

  init(): Record<string, unknown> {
    this.rebuildDerivedState();
    return {
      ok: true,
      db: this.health(),
    };
  }

  create(input: CreateIssueInput): IssueView {
    if (!input.title?.trim()) {
      throw new Error('title is required');
    }

    const tx = this.db.connection.transaction(() => {
      const id = this.generateIssueId(input.parentId);
      const issue = this.issuesRepo.create(id, {
        ...input,
        issueType: input.issueType ?? 'task',
      });

      const labels = input.labels ?? [];
      for (const label of labels) {
        this.labelRepo.add(id, label);
      }

      if (input.parentId) {
        if (!this.issuesRepo.exists(input.parentId)) {
          throw new Error(`Parent issue not found: ${input.parentId}`);
        }
        this.dependencyRepo.add(id, input.parentId, 'parent-child');
      }

      if (input.feature && input.phase) {
        this.phaseRepo.set(input.feature, input.phase);
      }

      this.eventRepo.log(id, 'created', 'leader', {
        title: input.title,
        issueType: input.issueType ?? 'task',
      });

      return issue;
    });

    const created = tx();
    this.rebuildDerivedState();
    return this.toIssueView(created);
  }

  show(id: string): IssueView {
    const issue = this.issuesRepo.findById(id);
    if (!issue) {
      throw new Error(`Issue not found: ${id}`);
    }
    return this.toIssueView(issue);
  }

  list(input: ListIssuesInput): IssueView[] {
    const rows = this.issuesRepo.list(input);
    return rows.map((row) => this.toIssueView(row));
  }

  update(input: UpdateIssueInput): IssueView {
    const existing = this.issuesRepo.findById(input.id);
    if (!existing) {
      throw new Error(`Issue not found: ${input.id}`);
    }

    if (input.state && input.state !== existing.state) {
      const role = (input.actor === 'worker' ? 'worker' : 'leader') as 'worker' | 'leader';
      const rule = this.stateManager.canActorTransition(role, existing.issue_type, existing.state, input.state);
      if (!rule.allowed) {
        throw new Error(rule.reason ?? 'Invalid state transition');
      }
    }

    const tx = this.db.connection.transaction(() => {
      const updated = this.issuesRepo.update(input);
      this.eventRepo.log(input.id, 'updated', input.actor ?? 'leader', {
        patch: {
          title: input.title,
          description: input.description,
          priority: input.priority,
          assignee: input.assignee,
          ownerActor: input.ownerActor,
          status: input.status,
          state: input.state,
          phase: input.phase,
        },
      });
      return updated;
    });

    const updated = tx();
    this.rebuildDerivedState();
    return this.toIssueView(updated);
  }

  claim(id: string, actor: string): IssueView {
    const tx = this.db.connection.transaction(() => {
      const issue = this.issuesRepo.findById(id);
      if (!issue) throw new Error(`Issue not found: ${id}`);
      if (issue.status === 'closed') throw new Error(`Issue ${id} is closed`);
      if (issue.state !== 'open') throw new Error(`Issue ${id} is not claimable from state ${issue.state}`);

      const rule = this.stateManager.canActorTransition('worker', issue.issue_type, issue.state, 'in_progress');
      if (!rule.allowed) {
        throw new Error(rule.reason ?? 'claim transition not allowed');
      }

      const updated = this.issuesRepo.update({
        id,
        state: 'in_progress',
        status: 'in_progress',
        assignee: actor,
        ownerActor: actor,
        actor,
      });

      this.eventRepo.log(id, 'claimed', actor, { from: issue.assignee, to: actor });
      return updated;
    });

    const updated = tx();
    this.rebuildDerivedState();
    return this.toIssueView(updated);
  }

  reportDone(id: string, actor: string): IssueView {
    const tx = this.db.connection.transaction(() => {
      const issue = this.issuesRepo.findById(id);
      if (!issue) throw new Error(`Issue not found: ${id}`);

      const rule = this.stateManager.canActorTransition('worker', issue.issue_type, issue.state, 'done_by_worker');
      if (!rule.allowed) {
        throw new Error(rule.reason ?? 'report-done transition not allowed');
      }

      const updated = this.issuesRepo.update({
        id,
        state: 'done_by_worker',
        status: 'in_progress',
        ownerActor: actor,
        actor,
      });

      this.eventRepo.log(id, 'reported_done', actor, { state: 'done_by_worker' });
      return updated;
    });

    const updated = tx();
    this.rebuildDerivedState();
    return this.toIssueView(updated);
  }

  close(id: string, reason: string, actor: string): IssueView {
    const tx = this.db.connection.transaction(() => {
      const issue = this.issuesRepo.findById(id);
      if (!issue) throw new Error(`Issue not found: ${id}`);
      if (issue.status === 'closed') return issue;

      if (issue.issue_type === 'plan' || issue.issue_type === 'epic') {
        if (issue.state === 'open') {
          const readyRule = this.stateManager.canActorTransition('leader', issue.issue_type, issue.state, 'ready_to_close');
          if (!readyRule.allowed) throw new Error(readyRule.reason ?? 'Invalid transition');
          this.issuesRepo.update({ id, state: 'ready_to_close', status: 'in_progress', actor });
        }

        const current = this.issuesRepo.findById(id)!;
        const closeRule = this.stateManager.canActorTransition('leader', issue.issue_type, current.state, 'closed');
        if (!closeRule.allowed) {
          throw new Error(closeRule.reason ?? 'Invalid close transition');
        }
      }

      if (!(issue.issue_type === 'plan' || issue.issue_type === 'epic')) {
        const current = this.issuesRepo.findById(id)!;
        if (current.state === 'done_by_worker') {
          const verifyRule = this.stateManager.canActorTransition('leader', current.issue_type, current.state, 'verified');
          if (verifyRule.allowed) {
            this.issuesRepo.update({ id, state: 'verified', status: 'in_progress', actor });
          }
        }
      }

      const closed = this.issuesRepo.markClosed(id, reason);
      this.eventRepo.log(id, 'closed', actor, { reason });
      return closed;
    });

    const closed = tx();
    this.rebuildDerivedState();
    return this.toIssueView(closed);
  }

  release(id: string, actor: string): IssueView {
    const tx = this.db.connection.transaction(() => {
      const issue = this.issuesRepo.findById(id);
      if (!issue) throw new Error(`Issue not found: ${id}`);
      if (issue.state !== 'in_progress') {
        throw new Error(`Issue ${id} is not in progress`);
      }

      const rule = this.stateManager.canActorTransition('leader', issue.issue_type, issue.state, 'open');
      if (!rule.allowed) {
        throw new Error(rule.reason ?? 'release transition not allowed');
      }

      const updated = this.issuesRepo.update({
        id,
        state: 'open',
        status: 'open',
        assignee: '',
        actor,
      });
      this.eventRepo.log(id, 'released', actor, {});
      return updated;
    });

    const updated = tx();
    this.rebuildDerivedState();
    return this.toIssueView(updated);
  }

  history(id: string, limit: number): Array<{ id: number; eventType: string; actor: string; data: Record<string, unknown>; createdAt: string }> {
    if (!this.issuesRepo.exists(id)) {
      throw new Error(`Issue not found: ${id}`);
    }

    return this.eventRepo.list(id, limit).map((event) => ({
      id: event.id,
      eventType: event.event_type,
      actor: event.actor,
      data: parseJson<Record<string, unknown>>(event.data, {}),
      createdAt: event.created_at,
    }));
  }

  takeover(id: string, to: string, reason: string, actor: string): IssueView {
    if (!to.trim()) {
      throw new Error('target assignee is required');
    }

    const tx = this.db.connection.transaction(() => {
      const issue = this.issuesRepo.findById(id);
      if (!issue) throw new Error(`Issue not found: ${id}`);
      const metadata = parseJson<Record<string, unknown>>(issue.metadata, {});
      const takeoverCount = Number(metadata.takeovers ?? 0) + 1;

      const updated = this.issuesRepo.update({
        id,
        assignee: to,
        ownerActor: to,
        state: issue.state === 'open' ? 'in_progress' : issue.state,
        status: issue.status === 'open' ? 'in_progress' : issue.status,
        metadata: {
          ...metadata,
          takeovers: takeoverCount,
          lastTakeoverAt: nowIso(),
        },
        actor,
      });

      this.eventRepo.log(id, 'takeover', actor, {
        from: issue.assignee,
        to,
        reason,
        takeovers: takeoverCount,
      });

      return updated;
    });

    const updated = tx();
    this.rebuildDerivedState();
    return this.toIssueView(updated);
  }

  ready(input: ListIssuesInput = {}): IssueView[] {
    this.rebuildDerivedState();
    const blocked = new Set(this.blockedCacheRepo.list());
    const rows = this.issuesRepo.list({ ...input, status: 'open' });
    return rows.filter((row) => !blocked.has(row.id)).map((row) => this.toIssueView(row));
  }

  prime(input: { feature?: string; limit?: number } = {}): string {
    const stats = this.stats(input.feature);
    const ready = this.ready({ feature: input.feature, limit: input.limit ?? 8 });
    const active = this.issuesRepo.list({ feature: input.feature, status: 'in_progress', limit: input.limit ?? 8 });

    const lines = [
      '# Memory Prime',
      '',
      `- Total: ${stats.total}`,
      `- Open: ${stats.open}`,
      `- In progress: ${stats.in_progress}`,
      `- Closed: ${stats.closed}`,
      `- Blocked: ${stats.blocked}`,
      `- Ready: ${stats.ready}`,
      '',
      '## Ready',
    ];

    if (ready.length === 0) {
      lines.push('- none');
    } else {
      for (const issue of ready.slice(0, input.limit ?? 8)) {
        lines.push(`- ${issue.id}: ${issue.title} (${issue.issueType})`);
      }
    }

    lines.push('', '## In Progress');
    if (active.length === 0) {
      lines.push('- none');
    } else {
      for (const issue of active.slice(0, input.limit ?? 8)) {
        lines.push(`- ${issue.id}: ${issue.title} [${issue.assignee || 'unassigned'}]`);
      }
    }

    return `${lines.join('\n')}\n`;
  }

  stats(feature?: string): Record<string, number> {
    this.rebuildDerivedState();
    const issues = this.issuesRepo.list({
      feature,
      limit: 10_000,
      includeClosed: true,
    } as ListIssuesInput & { includeClosed: boolean });
    const issueIds = new Set(issues.map((issue) => issue.id));

    let open = 0;
    let inProgress = 0;
    let closed = 0;
    for (const issue of issues) {
      if (issue.status === 'open') open++;
      else if (issue.status === 'in_progress') inProgress++;
      else if (issue.status === 'closed') closed++;
    }

    const blockedIds = this.blockedCacheRepo.list().filter((id) => issueIds.has(id));
    const blockedSet = new Set(blockedIds);
    const ready = issues.filter((issue) => issue.status === 'open' && !blockedSet.has(issue.id)).length;

    const cyclesAll = this.dependencyEngine.findCycles();
    const cycles = feature
      ? cyclesAll.filter((cycle) => cycle.some((id) => issueIds.has(id))).length
      : cyclesAll.length;

    return {
      total: issues.length,
      open,
      in_progress: inProgress,
      closed,
      blocked: blockedIds.length,
      ready,
      cycles,
    };
  }

  stalled(input: StalledQueryInput = {}): IssueView[] {
    const minutes = Math.max(1, input.minutes ?? 10);
    const cutoff = Date.now() - minutes * 60 * 1000;
    const rows = this.issuesRepo.list({
      feature: input.feature,
      status: 'in_progress',
      limit: input.limit ?? 100,
      includeClosed: false,
    } as ListIssuesInput & { includeClosed: boolean });

    return rows
      .filter((row) => new Date(row.updated_at).getTime() <= cutoff)
      .map((row) => this.toIssueView(row));
  }

  checkpoint(feature?: string): Record<string, unknown> {
    const ready = this.ready({ feature, limit: 50 });
    const stalled = this.stalled({ feature, limit: 50, minutes: 10 });
    const inProgress = this.issuesRepo.list({ feature, status: 'in_progress', limit: 50 }).map((row) => this.toIssueView(row));

    return {
      generatedAt: nowIso(),
      feature: feature ?? '',
      stats: this.stats(feature),
      ready,
      inProgress,
      stalled,
    };
  }

  addDependency(input: AddDependencyInput): Record<string, unknown> {
    if (!this.issuesRepo.exists(input.issueId)) {
      throw new Error(`Issue not found: ${input.issueId}`);
    }
    if (!this.issuesRepo.exists(input.dependsOnId)) {
      throw new Error(`Dependency issue not found: ${input.dependsOnId}`);
    }

    this.rebuildDependencyEngine();
    const cycleCheck = this.dependencyEngine.addEdge({
      from: input.issueId,
      to: input.dependsOnId,
      type: input.depType ?? 'blocks',
    });

    if (!cycleCheck.ok) {
      throw new Error(cycleCheck.error ?? 'Dependency would create cycle');
    }

    const tx = this.db.connection.transaction(() => {
      this.dependencyRepo.add(input.issueId, input.dependsOnId, input.depType ?? 'blocks');
      this.eventRepo.log(input.issueId, 'dependency_added', 'leader', {
        dependsOnId: input.dependsOnId,
        depType: input.depType ?? 'blocks',
      });
    });

    tx();
    this.rebuildDerivedState();

    return {
      ok: true,
      issueId: input.issueId,
      dependsOnId: input.dependsOnId,
      depType: input.depType ?? 'blocks',
    };
  }

  graph(feature?: string): Record<string, unknown> {
    this.rebuildDerivedState();
    const issues = this.issuesRepo.list({ feature, limit: 1000, includeClosed: true } as ListIssuesInput & { includeClosed: boolean });
    const issueIds = new Set(issues.map((issue) => issue.id));
    const deps = this.dependencyRepo
      .list()
      .filter((dep) => issueIds.has(dep.issue_id) && issueIds.has(dep.depends_on_id));
    const topologicalOrder = this.dependencyEngine.topologicalOrder().filter((id) => issueIds.has(id));

    return {
      nodes: issues.map((issue) => ({
        id: issue.id,
        title: issue.title,
        status: issue.status,
        state: issue.state,
      })),
      edges: deps,
      blocked: this.blockedCacheRepo.list().filter((id) => issueIds.has(id)),
      topologicalOrder,
    };
  }

  cycles(feature?: string): string[][] {
    this.rebuildDerivedState();
    if (!feature) {
      return this.dependencyEngine.findCycles();
    }

    const cycles = this.dependencyEngine.findCycles();
    const featureIds = new Set(this.issuesRepo.list({ feature, limit: 2000 }).map((issue) => issue.id));
    return cycles.filter((cycle) => cycle.some((id) => featureIds.has(id)));
  }

  phaseGet(input: PhaseGetInput): Record<string, unknown> {
    const row = this.phaseRepo.get(input.feature);
    return {
      feature: input.feature,
      phase: row?.phase ?? 'discuss',
      updatedAt: row?.updated_at ?? '',
    };
  }

  phaseSet(input: PhaseSetInput): Record<string, unknown> {
    const row = this.phaseRepo.set(input.feature, input.phase);
    return {
      ok: true,
      feature: row.feature_slug,
      phase: row.phase,
      updatedAt: row.updated_at,
    };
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
    const tx = this.db.connection.transaction(() => {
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

  sessionSetup(input: SessionSetupInput): SessionStatusView {
    return this.sessionService.sessionSetup(input);
  }

  sessionStatus(input: SessionStatusInput): SessionStatusView {
    return this.sessionService.sessionStatus(input);
  }

  sessionMerge(input: SessionMergeInput): Record<string, unknown> {
    return this.sessionService.sessionMerge(input);
  }

  sessionCleanup(input: SessionCleanupInput): Record<string, unknown> {
    return this.sessionService.sessionCleanup(input);
  }

  sessionReconcile(): Record<string, unknown> {
    return this.sessionService.sessionReconcile();
  }

  private toIssueView(issue: MemoryIssueRow): IssueView {
    const deps = this.dependencyRepo.listForIssue(issue.id).map((dep) => ({
      issueId: dep.issue_id,
      dependsOnId: dep.depends_on_id,
      depType: dep.dep_type,
    }));

    const blocksIssues = this.dependencyRepo
      .listBlockedBy(issue.id)
      .filter((dep) => dep.dep_type === 'blocks' || dep.dep_type === 'parent-child')
      .map((dep) => dep.issue_id);

    return {
      id: issue.id,
      title: issue.title,
      description: issue.description,
      issueType: issue.issue_type,
      status: issue.status,
      state: issue.state,
      priority: issue.priority,
      feature: issue.feature_slug,
      planNumber: issue.plan_number,
      phase: issue.phase,
      assignee: issue.assignee,
      ownerActor: issue.owner_actor,
      closeReason: issue.close_reason,
      metadata: parseJson<Record<string, unknown>>(issue.metadata, {}),
      createdAt: issue.created_at,
      updatedAt: issue.updated_at,
      closedAt: issue.closed_at,
      labels: this.labelRepo.list(issue.id),
      deps,
      blocksIssues,
    };
  }

  private rebuildDerivedState(): void {
    this.rebuildDependencyEngine();
    const blocked: string[] = [];
    const graph = this.graphSnapshot();
    for (const issueId of graph.nodes.keys()) {
      if (this.dependencyEngine.isBlocked(issueId)) {
        blocked.push(issueId);
      }
    }
    this.blockedCacheRepo.replace(blocked);
  }

  private graphSnapshot(): {
    nodes: Map<string, { id: string; status: 'open' | 'in_progress' | 'closed' }>;
    edges: Array<{ from: string; to: string; type: 'blocks' | 'parent-child' | 'related' | 'discovered-from' }>;
  } {
    const nodes = new Map<string, { id: string; status: 'open' | 'in_progress' | 'closed' }>();
    const allIssues = this.issuesRepo.list({ includeClosed: true, limit: 10_000 } as ListIssuesInput & { includeClosed: boolean });
    for (const issue of allIssues) {
      nodes.set(issue.id, {
        id: issue.id,
        status: issue.status,
      });
    }

    const edges = this.dependencyRepo.list().map((dep) => ({
      from: dep.issue_id,
      to: dep.depends_on_id,
      type: dep.dep_type,
    }));

    return { nodes, edges };
  }

  private rebuildDependencyEngine(): void {
    const snapshot = this.graphSnapshot();
    this.dependencyEngine.load([...snapshot.nodes.values()], snapshot.edges);
  }

  private generateIssueId(parentId?: string): string {
    if (parentId) {
      const childNumber = this.issuesRepo.incrementChildCounter(parentId);
      return `${parentId}.${childNumber}`;
    }

    for (let attempts = 0; attempts < 10; attempts++) {
      const id = `cn-${Date.now().toString(36)}${Math.floor(Math.random() * 1_679_616).toString(36)}`;
      if (!this.issuesRepo.exists(id)) {
        return id;
      }
    }

    throw new Error('Could not generate unique issue id');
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

    const phases = this.db.connection.prepare('SELECT * FROM feature_phases ORDER BY feature_slug ASC').all() as Record<string, unknown>[];
    for (const row of phases) {
      rows.push({ table: 'feature_phases', row });
    }

    const sessions = this.db.connection.prepare('SELECT * FROM worktree_sessions ORDER BY created_at ASC').all() as Record<string, unknown>[];
    for (const row of sessions) {
      rows.push({ table: 'worktree_sessions', row });
    }

    const items = this.db.connection.prepare('SELECT * FROM worktree_items ORDER BY session_id ASC, merge_order ASC').all() as Record<string, unknown>[];
    for (const row of items) {
      rows.push({ table: 'worktree_items', row });
    }

    const worktreeEvents = this.db.connection.prepare('SELECT * FROM worktree_events ORDER BY id ASC').all() as Record<string, unknown>[];
    for (const row of worktreeEvents) {
      rows.push({ table: 'worktree_events', row });
    }

    return rows;
  }

  private upsertImportedRow(table: string, row: Record<string, unknown>): void {
    switch (table) {
      case 'issues':
        this.db.connection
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
        this.db.connection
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
        this.db.connection
          .prepare(`
            INSERT OR IGNORE INTO events(id, issue_id, event_type, actor, data, created_at)
            VALUES(@id, @issue_id, @event_type, @actor, @data, @created_at)
          `)
          .run(row);
        break;

      case 'labels':
        this.db.connection
          .prepare(`
            INSERT INTO labels(issue_id, label)
            VALUES(@issue_id, @label)
            ON CONFLICT(issue_id, label) DO NOTHING
          `)
          .run(row);
        break;

      case 'feature_phases':
        this.db.connection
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
        this.db.connection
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
        this.db.connection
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
        this.db.connection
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

export function formatMemoryOutput(data: unknown, asJson: boolean): string {
  if (asJson) {
    return `${JSON.stringify(data, null, 2)}\n`;
  }
  if (typeof data === 'string') {
    return data.endsWith('\n') ? data : `${data}\n`;
  }
  if (Array.isArray(data) || typeof data === 'object') {
    return `${JSON.stringify(data, null, 2)}\n`;
  }
  return `${String(data)}\n`;
}

export function safeStringifyData(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  return stringifyJson(value);
}

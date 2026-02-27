import { MemoryDb } from './db.js';
import {
  AddDependencyInput,
  RemoveDependencyInput,
  AgentMessageListInput,
  AgentMessageReadInput,
  AgentMessageRow,
  AgentMessageSendInput,
  AgentMessageStatus,
  AgentSessionCompleteInput,
  AgentSessionStartInput,
  AgentSessionUpdateInput,
  CreateIssueInput,
  ExportInput,
  ImportInput,
  ListIssuesInput,
  OrchestratorEventInput,
  MemoryIssueRow,
  MemoryIssueState,
  MemoryIssueStatus,
  MemoryIssueType,
  OrchestratorEventLevel,
  RunCompleteInput,
  CheckpointQueryInput,
  CheckpointStoreInput,
  PhaseGetInput,
  PhaseSetInput,
  RecoveryCheckpointRow,
  RunStartInput,
  ResumeBootstrapInput,
  SessionReconcileInput,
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
import { OrchestratorRepository } from './repositories/orchestratorRepository.js';
import { CheckpointRepository } from './repositories/checkpointRepository.js';
import { AgentMessageRepository } from './repositories/agentMessageRepository.js';
import { parseJson, stringifyJson } from './repositories/shared.js';
import { TaskStateManager } from '../../tasks/taskStateManager.js';
import { TaskDependencyEngine } from '../../tasks/taskDependencyEngine.js';
import { SessionService } from './sessionService.js';
import { SyncService } from './syncService.js';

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
    baseCommit: string;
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

interface RunView {
  id: string;
  feature: string;
  mode: 'solo' | 'team';
  command: string;
  status: 'active' | 'completed' | 'failed' | 'cancelled';
  startedAt: string;
  completedAt: string;
  metadata: Record<string, unknown>;
}

interface AgentSessionView {
  id: string;
  runId: string;
  agentName: string;
  capability: string;
  taskId: string;
  parentAgent: string;
  state: 'queued' | 'working' | 'stalled' | 'done' | 'failed' | 'cancelled';
  turns: number;
  startedAt: string;
  lastActivityAt: string;
  completedAt: string;
  metadata: Record<string, unknown>;
}

interface OrchestratorEventView {
  id: number;
  runId: string;
  sessionId: string;
  agentName: string;
  eventType: string;
  level: OrchestratorEventLevel;
  data: Record<string, unknown>;
  createdAt: string;
}

interface AgentMessageView {
  id: string;
  runId: string;
  fromAgent: string;
  toAgent: string;
  subject: string;
  body: string;
  status: AgentMessageStatus;
  createdAt: string;
  readAt: string;
  metadata: Record<string, unknown>;
}

interface RecoveryCheckpointView {
  id: number;
  runId: string;
  feature: string;
  command: string;
  step: string;
  type: 'transition' | 'resume' | 'manual';
  payload: Record<string, unknown>;
  createdAt: string;
}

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
  private readonly orchestratorRepo: OrchestratorRepository;
  private readonly agentMessageRepo: AgentMessageRepository;
  private readonly checkpointRepo: CheckpointRepository;
  private readonly stateManager = new TaskStateManager();
  private readonly dependencyEngine = new TaskDependencyEngine();
  private readonly sessionService: SessionService;
  private readonly syncService: SyncService;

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
    this.orchestratorRepo = new OrchestratorRepository(this.db.connection);
    this.agentMessageRepo = new AgentMessageRepository(this.db.connection);
    this.checkpointRepo = new CheckpointRepository(this.db.connection);
    this.sessionService = new SessionService(
      workspaceRoot,
      this.sessionRepo,
      this.issuesRepo,
      this.eventRepo,
      (input) => this.ready(input),
    );
    this.syncService = new SyncService(
      workspaceRoot,
      this.db.connection,
      this.issuesRepo,
      this.dependencyRepo,
      this.eventRepo,
      this.labelRepo,
      () => this.rebuildDerivedState(),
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

      const updated = this.issuesRepo.claimOpen(id, actor);
      if (!updated) {
        const latest = this.issuesRepo.findById(id);
        if (!latest) {
          throw new Error(`Issue not found: ${id}`);
        }
        if (latest.status === 'closed') {
          throw new Error(`Issue ${id} is closed`);
        }
        throw new Error(`Issue ${id} is not claimable from state ${latest.state}`);
      }

      this.eventRepo.log(id, 'claimed', actor, { from: issue.assignee, to: actor });
      return updated;
    });

    const updated = tx();
    this.rebuildDerivedState();
    this.recordTransitionCheckpoint('claim', {
      feature: updated.feature_slug,
      command: 'claim',
      payload: {
        issueId: updated.id,
        actor,
        state: updated.state,
        status: updated.status,
      },
    });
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
    this.recordTransitionCheckpoint('report-done', {
      feature: updated.feature_slug,
      command: 'report-done',
      payload: {
        issueId: updated.id,
        actor,
        state: updated.state,
        status: updated.status,
      },
    });
    return this.toIssueView(updated);
  }

  close(id: string, reason: string, actor: string): IssueView {
    const tx = this.db.connection.transaction(() => {
      const issue = this.issuesRepo.findById(id);
      if (!issue) throw new Error(`Issue not found: ${id}`);
      if (issue.status === 'closed') return issue;
      if (this.isWorkerActor(actor)) {
        throw new Error('Only leader actors can close issues');
      }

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

        const verified = this.issuesRepo.findById(id)!;
        if (verified.state !== 'verified') {
          throw new Error(`Task ${id} must be verified by a leader before close (state=${verified.state})`);
        }
      }

      const closed = this.issuesRepo.markClosed(id, reason);
      this.eventRepo.log(id, 'closed', actor, { reason });
      return closed;
    });

    const closed = tx();
    this.rebuildDerivedState();
    this.recordTransitionCheckpoint('close', {
      feature: closed.feature_slug,
      command: 'close',
      payload: {
        issueId: closed.id,
        actor,
        reason,
        state: closed.state,
        status: closed.status,
      },
    });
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
    });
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
    });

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

  checkpointStore(input: CheckpointStoreInput): RecoveryCheckpointView {
    const row = this.checkpointRepo.create({
      runId: input.runId,
      feature: input.feature,
      command: input.command,
      step: input.step,
      type: input.type ?? 'manual',
      payload: input.payload ?? {},
    });
    return this.toCheckpointView(row);
  }

  checkpointLatest(input: CheckpointQueryInput = {}): RecoveryCheckpointView | null {
    const row = this.checkpointRepo.latest(input);
    if (!row) return null;
    return this.toCheckpointView(row);
  }

  resumeBootstrap(input: ResumeBootstrapInput = {}): Record<string, unknown> {
    const requestedRunId = input.runId?.trim() ?? '';
    let feature = input.feature?.trim() ?? '';
    const limit = Math.max(1, Math.min(input.limit ?? 8, 50));

    let activeRun: RunView | null = null;
    if (requestedRunId) {
      activeRun = this.runGet(requestedRunId);
    } else {
      activeRun = this.runActive(feature || undefined, 'team') ?? this.runActive(feature || undefined, 'solo');
    }

    const runId = requestedRunId || activeRun?.id || '';
    if (!feature && activeRun?.feature) {
      feature = activeRun.feature;
    }

    const reconciled = this.sessionReconcile({ runId: runId || undefined, feature: feature || undefined });
    const checkpoint = this.checkpointLatest({ runId: runId || undefined, feature: feature || undefined });
    if (!feature && checkpoint?.feature) {
      feature = checkpoint.feature;
    }

    const phaseInfo = feature ? this.phaseGet({ feature }) : null;
    const phase = phaseInfo && typeof phaseInfo.phase === 'string' ? phaseInfo.phase : '';
    const stats = this.stats(feature || undefined);
    const ready = this.ready({ feature: feature || undefined, limit });
    const prime = this.prime({ feature: feature || undefined, limit });
    const recentCheckpoints = this.checkpointRepo
      .listRecent(5, { runId: runId || undefined, feature: feature || undefined })
      .map((row) => this.toCheckpointView(row));

    const nextCommand = this.suggestResumeCommand({
      run: activeRun,
      feature,
      phase,
    });

    const bootstrap = {
      recoveredAt: nowIso(),
      runId,
      feature,
      phase,
      activeRun,
      checkpoint,
      recentCheckpoints,
      reconciled,
      stats,
      ready,
      prime,
      nextCommand,
    };

    this.recordTransitionCheckpoint('resume-bootstrap', {
      runId,
      feature,
      command: 'resume-bootstrap',
      type: 'resume',
      payload: {
        nextCommand,
        ready: ready.length,
        open: stats.open,
        inProgress: stats.in_progress,
      },
    });

    return bootstrap;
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

  removeDependency(input: RemoveDependencyInput): Record<string, unknown> {
    if (!this.issuesRepo.exists(input.issueId)) {
      throw new Error(`Issue not found: ${input.issueId}`);
    }
    if (!this.issuesRepo.exists(input.dependsOnId)) {
      throw new Error(`Dependency issue not found: ${input.dependsOnId}`);
    }

    const tx = this.db.connection.transaction(() => {
      this.dependencyRepo.remove(input.issueId, input.dependsOnId);
      this.eventRepo.log(input.issueId, 'dependency_removed', 'leader', {
        dependsOnId: input.dependsOnId,
      });
    });

    tx();
    this.rebuildDerivedState();

    return {
      ok: true,
      issueId: input.issueId,
      dependsOnId: input.dependsOnId,
    };
  }

  graph(feature?: string): Record<string, unknown> {
    this.rebuildDerivedState();
    const issues = this.issuesRepo.list({ feature, limit: 1000, includeClosed: true });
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
    this.recordTransitionCheckpoint('phase-set', {
      feature: row.feature_slug,
      command: 'phase-set',
      payload: {
        feature: row.feature_slug,
        phase: row.phase,
      },
    });
    return {
      ok: true,
      feature: row.feature_slug,
      phase: row.phase,
      updatedAt: row.updated_at,
    };
  }

  exportJsonl(input: ExportInput = {}): Record<string, unknown> {
    return this.syncService.exportJsonl(input);
  }

  importJsonl(input: ImportInput = {}): Record<string, unknown> {
    return this.syncService.importJsonl(input);
  }

  sync(input: ExportInput = {}): Record<string, unknown> {
    return this.syncService.sync(input);
  }

  sessionSetup(input: SessionSetupInput): SessionStatusView {
    const view = this.sessionService.sessionSetup(input);
    this.recordTransitionCheckpoint('session-setup', {
      runId: input.runId,
      feature: input.feature,
      command: 'session-setup',
      payload: {
        runId: input.runId,
        feature: input.feature,
        status: view.session.status,
        baseBranch: view.session.baseBranch,
        baseCommit: view.session.baseCommit,
        targetBranch: view.session.targetBranch,
        items: view.items.length,
        tasks: view.items.map((item) => ({
          issueId: item.issueId,
          branch: item.branch,
          mergeOrder: item.mergeOrder,
          status: item.status,
        })),
      },
    });
    return view;
  }

  sessionStatus(input: SessionStatusInput): SessionStatusView {
    return this.sessionService.sessionStatus(input);
  }

  sessionMerge(input: SessionMergeInput): Record<string, unknown> {
    const result = this.sessionService.sessionMerge(input);
    const session = this.sessionRepo.getByRunId(input.runId);
    const tasks = session ? this.sessionRepo.getItems(session.id) : [];
    this.recordTransitionCheckpoint('session-merge', {
      runId: input.runId,
      feature: session?.feature_slug,
      command: 'session-merge',
      payload: {
        runId: input.runId,
        ok: (result as { ok?: unknown }).ok !== false,
        status: session?.status ?? '',
        targetBranch: session?.target_branch ?? '',
        mergedIndex: session?.merged_index ?? -1,
        conflictIndex: session?.conflict_index ?? -1,
        tasks: tasks.map((item) => ({
          issueId: item.issue_id,
          branch: item.branch,
          mergeOrder: item.merge_order,
          status: item.status,
          resolvedTier: item.resolved_tier,
        })),
      },
    });
    return result;
  }

  sessionCleanup(input: SessionCleanupInput): Record<string, unknown> {
    const result = this.sessionService.sessionCleanup(input);
    const session = this.sessionRepo.getByRunId(input.runId);
    const tasks = session ? this.sessionRepo.getItems(session.id) : [];
    this.recordTransitionCheckpoint('session-cleanup', {
      runId: input.runId,
      feature: session?.feature_slug,
      command: 'session-cleanup',
      payload: {
        runId: input.runId,
        status: session?.status ?? 'cleaned',
        deleteBranches: input.deleteBranches ?? false,
        targetBranch: session?.target_branch ?? '',
        tasks: tasks.map((item) => ({
          issueId: item.issue_id,
          branch: item.branch,
          mergeOrder: item.merge_order,
          status: item.status,
          resolvedTier: item.resolved_tier,
        })),
      },
    });
    return result;
  }

  sessionReconcile(input: SessionReconcileInput = {}): Record<string, unknown> {
    const result = this.sessionService.sessionReconcile(input);
    const missingRuns = Array.isArray((result as { missingRuns?: unknown }).missingRuns)
      ? ((result as { missingRuns?: unknown[] }).missingRuns ?? []).filter(
        (runId): runId is string => typeof runId === 'string' && runId.trim().length > 0,
      )
      : [];
    if (missingRuns.length === 0 && !input.runId?.trim()) {
      const checkpointCandidates = this.checkpointRepo.listRecent(25, {
        feature: input.feature?.trim() || undefined,
      });
      for (const row of checkpointCandidates) {
        const runId = row.run_id.trim();
        if (!runId) continue;
        if (this.sessionRepo.getByRunId(runId)) continue;
        if (!missingRuns.includes(runId)) {
          missingRuns.push(runId);
        }
      }
    }
    const checkpointFallback = this.reconcileMissingRunsFromCheckpoints(missingRuns);
    this.recordTransitionCheckpoint('session-reconcile', {
      command: 'session-reconcile',
      payload: {
        ...(result as Record<string, unknown>),
        checkpointFallback,
      },
    });
    return {
      ...result,
      checkpointFallback,
    };
  }

  runStart(input: RunStartInput): RunView {
    const run = this.orchestratorRepo.startRun({
      runId: input.runId,
      feature: input.feature?.trim() ?? '',
      mode: input.mode ?? 'team',
      command: input.command ?? '',
      metadata: input.metadata ?? {},
    });
    this.recordTransitionCheckpoint('run-start', {
      runId: run.id,
      feature: run.feature_slug,
      command: 'run-start',
      payload: {
        runId: run.id,
        feature: run.feature_slug,
        mode: run.mode,
        status: run.status,
        command: run.command,
      },
    });
    return this.toRunView(run);
  }

  runActive(feature?: string, mode?: 'solo' | 'team'): RunView | null {
    const row = this.orchestratorRepo.getActiveRun(feature, mode);
    return row ? this.toRunView(row) : null;
  }

  runList(input: {
    feature?: string;
    mode?: 'solo' | 'team';
    status?: 'active' | 'completed' | 'failed' | 'cancelled';
    limit?: number;
  } = {}): RunView[] {
    return this.orchestratorRepo.listRuns(input).map((row) => this.toRunView(row));
  }

  runGet(runId: string): RunView {
    const row = this.orchestratorRepo.getRun(runId);
    if (!row) {
      throw new Error(`Run not found: ${runId}`);
    }
    return this.toRunView(row);
  }

  runComplete(input: RunCompleteInput): RunView {
    const row = this.orchestratorRepo.completeRun({
      runId: input.runId,
      status: input.status ?? 'completed',
      metadata: input.metadata,
    });
    this.recordTransitionCheckpoint('run-complete', {
      runId: row.id,
      feature: row.feature_slug,
      command: 'run-complete',
      payload: {
        runId: row.id,
        status: row.status,
      },
    });
    return this.toRunView(row);
  }

  agentSessionStart(input: AgentSessionStartInput): AgentSessionView {
    const row = this.orchestratorRepo.startAgentSession(input);
    return this.toAgentSessionView(row);
  }

  agentSessionUpdate(input: AgentSessionUpdateInput): AgentSessionView {
    const row = this.orchestratorRepo.updateAgentSession(input);
    return this.toAgentSessionView(row);
  }

  agentSessionComplete(input: AgentSessionCompleteInput): AgentSessionView {
    const row = this.orchestratorRepo.completeAgentSession(input);
    return this.toAgentSessionView(row);
  }

  agentMessageSend(input: AgentMessageSendInput): AgentMessageView {
    if (!this.orchestratorRepo.getRun(input.runId)) {
      throw new Error(`Run not found: ${input.runId}`);
    }
    const row = this.agentMessageRepo.send(input);
    return this.toAgentMessageView(row);
  }

  agentMessageList(input: AgentMessageListInput): AgentMessageView[] {
    return this.agentMessageRepo.list(input).map((row) => this.toAgentMessageView(row));
  }

  agentMessageRead(input: AgentMessageReadInput): AgentMessageView {
    const row = this.agentMessageRepo.markRead(input);
    return this.toAgentMessageView(row);
  }

  orchestratorEvent(input: OrchestratorEventInput): OrchestratorEventView {
    const row = this.orchestratorRepo.logEvent(input);
    this.recordTransitionCheckpoint('orchestrator-event', {
      runId: input.runId,
      command: 'orchestrator-event',
      payload: {
        eventType: input.eventType,
        level: input.level ?? 'info',
        agentName: input.agentName ?? '',
      },
    });
    return this.toOrchestratorEventView(row);
  }

  runSnapshot(runId: string): { run: RunView; sessions: AgentSessionView[]; events: OrchestratorEventView[] } {
    const run = this.runGet(runId);
    const sessions = this.orchestratorRepo.listAgentSessions(runId).map((row) => this.toAgentSessionView(row));
    const events = this.orchestratorRepo.listEvents(runId).map((row) => this.toOrchestratorEventView(row));
    return { run, sessions, events };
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

  private toRunView(row: {
    id: string;
    feature_slug: string;
    mode: 'solo' | 'team';
    command: string;
    status: 'active' | 'completed' | 'failed' | 'cancelled';
    started_at: string;
    completed_at: string;
    metadata: string;
  }): RunView {
    return {
      id: row.id,
      feature: row.feature_slug,
      mode: row.mode,
      command: row.command,
      status: row.status,
      startedAt: row.started_at,
      completedAt: row.completed_at,
      metadata: parseJson<Record<string, unknown>>(row.metadata, {}),
    };
  }

  private toAgentSessionView(row: {
    id: string;
    run_id: string;
    agent_name: string;
    capability: string;
    task_id: string;
    parent_agent: string;
    state: 'queued' | 'working' | 'stalled' | 'done' | 'failed' | 'cancelled';
    turns: number;
    started_at: string;
    last_activity_at: string;
    completed_at: string;
    metadata: string;
  }): AgentSessionView {
    return {
      id: row.id,
      runId: row.run_id,
      agentName: row.agent_name,
      capability: row.capability,
      taskId: row.task_id,
      parentAgent: row.parent_agent,
      state: row.state,
      turns: row.turns,
      startedAt: row.started_at,
      lastActivityAt: row.last_activity_at,
      completedAt: row.completed_at,
      metadata: parseJson<Record<string, unknown>>(row.metadata, {}),
    };
  }

  private toOrchestratorEventView(row: {
    id: number;
    run_id: string;
    session_id: string;
    agent_name: string;
    event_type: string;
    level: OrchestratorEventLevel;
    data: string;
    created_at: string;
  }): OrchestratorEventView {
    return {
      id: row.id,
      runId: row.run_id,
      sessionId: row.session_id,
      agentName: row.agent_name,
      eventType: row.event_type,
      level: row.level,
      data: parseJson<Record<string, unknown>>(row.data, {}),
      createdAt: row.created_at,
    };
  }

  private toAgentMessageView(row: AgentMessageRow): AgentMessageView {
    return {
      id: row.id,
      runId: row.run_id,
      fromAgent: row.from_agent,
      toAgent: row.to_agent,
      subject: row.subject,
      body: row.body,
      status: row.status,
      createdAt: row.created_at,
      readAt: row.read_at,
      metadata: parseJson<Record<string, unknown>>(row.metadata, {}),
    };
  }

  private toCheckpointView(row: RecoveryCheckpointRow): RecoveryCheckpointView {
    return {
      id: row.id,
      runId: row.run_id,
      feature: row.feature_slug,
      command: row.command,
      step: row.step,
      type: row.checkpoint_type,
      payload: parseJson<Record<string, unknown>>(row.payload, {}),
      createdAt: row.created_at,
    };
  }

  private reconcileMissingRunsFromCheckpoints(runIds: string[]): {
    recoveredRuns: number;
    closedIssues: number;
    recovered: Array<{
      runId: string;
      checkpointId: number;
      step: string;
      tasks: number;
      closedIssues: number;
      mergedByCheckpoint: boolean;
    }>;
  } {
    const recovered: Array<{
      runId: string;
      checkpointId: number;
      step: string;
      tasks: number;
      closedIssues: number;
      mergedByCheckpoint: boolean;
    }> = [];
    let closedIssues = 0;
    const uniqueRunIds = [...new Set(runIds.filter((runId) => runId.trim().length > 0))];

    for (const runId of uniqueRunIds) {
      const checkpoints = this.checkpointRepo.listRecent(25, { runId });
      if (checkpoints.length === 0) {
        continue;
      }

      const latest = checkpoints[0];
      const mergedByCheckpoint = checkpoints.some((row) => this.checkpointIndicatesMerged(row));
      const taskHints = this.extractCheckpointTaskHints(checkpoints);
      let closedForRun = 0;

      for (const task of taskHints) {
        const mergedByTaskStatus = task.status === 'merged';
        const mergedByAncestry = !!task.branch
          && this.sessionService.isBranchMergedIntoTarget(task.branch, task.targetBranch || 'HEAD').merged;
        if (!(mergedByCheckpoint || mergedByTaskStatus || mergedByAncestry)) {
          continue;
        }

        const reason = mergedByCheckpoint
          ? `reconciled:checkpoint:${latest.step}`
          : mergedByTaskStatus
            ? 'reconciled:checkpoint-task-status'
            : 'reconciled:checkpoint-git-ancestry';
        if (this.sessionService.closeIssueFromReconcile(task.issueId, reason)) {
          closedForRun += 1;
        }
      }

      closedIssues += closedForRun;
      recovered.push({
        runId,
        checkpointId: latest.id,
        step: latest.step,
        tasks: taskHints.length,
        closedIssues: closedForRun,
        mergedByCheckpoint,
      });
    }

    return {
      recoveredRuns: recovered.length,
      closedIssues,
      recovered,
    };
  }

  private extractCheckpointTaskHints(rows: RecoveryCheckpointRow[]): Array<{
    issueId: string;
    branch: string;
    targetBranch: string;
    status: string;
  }> {
    const byIssueId = new Map<string, {
      issueId: string;
      branch: string;
      targetBranch: string;
      status: string;
    }>();

    for (const row of rows.slice().reverse()) {
      const payload = parseJson<Record<string, unknown>>(row.payload, {});
      const defaultTargetBranch = typeof payload.targetBranch === 'string' ? payload.targetBranch : '';
      const tasksRaw = Array.isArray(payload.tasks) ? payload.tasks : [];
      for (const task of tasksRaw) {
        if (!task || typeof task !== 'object') continue;
        const typed = task as Record<string, unknown>;
        const issueId = typeof typed.issueId === 'string'
          ? typed.issueId.trim()
          : (typeof typed.id === 'string' ? typed.id.trim() : '');
        if (!issueId) continue;
        byIssueId.set(issueId, {
          issueId,
          branch: typeof typed.branch === 'string' ? typed.branch.trim() : '',
          targetBranch: typeof typed.targetBranch === 'string'
            ? typed.targetBranch.trim()
            : defaultTargetBranch,
          status: typeof typed.status === 'string' ? typed.status.trim() : '',
        });
      }
    }

    return [...byIssueId.values()];
  }

  private checkpointIndicatesMerged(row: RecoveryCheckpointRow): boolean {
    if (row.step === 'session-cleanup') {
      return true;
    }

    if (row.step !== 'session-merge') {
      return false;
    }

    const payload = parseJson<Record<string, unknown>>(row.payload, {});
    if (payload.ok === false) {
      return false;
    }

    const status = typeof payload.status === 'string' ? payload.status : '';
    return status === 'merged';
  }

  private suggestResumeCommand(input: { run: RunView | null; feature: string; phase: string }): string {
    const featurePart = input.feature ? ` ${input.feature}` : '';
    if (input.run?.status === 'active') {
      if (input.run.mode === 'team') {
        return `/team status${featurePart}`;
      }
      return `/status`;
    }

    const phaseMap: Record<string, string> = {
      discuss: '/plan',
      plan: '/implement',
      implement: '/verify',
      verify: '/review',
      review: '/ship',
    };
    const base = phaseMap[input.phase] ?? '/status';
    if (base === '/status' || !input.feature) {
      return base;
    }
    return `${base}${featurePart}`;
  }

  private isWorkerActor(actor: string): boolean {
    const normalized = actor.trim().toLowerCase();
    if (!normalized) return false;
    return normalized === 'worker'
      || normalized.startsWith('worker-')
      || normalized.startsWith('impl-')
      || normalized.includes('implementer');
  }

  private recordTransitionCheckpoint(inputStep: string, input: {
    runId?: string;
    feature?: string;
    command?: string;
    type?: 'transition' | 'resume' | 'manual';
    payload?: Record<string, unknown>;
  }): void {
    try {
      this.checkpointRepo.create({
        runId: input.runId,
        feature: input.feature,
        command: input.command,
        step: inputStep,
        type: input.type ?? 'transition',
        payload: input.payload ?? {},
      });
    } catch {
      // Checkpoint persistence should not fail the primary command path.
    }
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
    const allIssues = this.issuesRepo.list({ includeClosed: true, limit: 10_000 });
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

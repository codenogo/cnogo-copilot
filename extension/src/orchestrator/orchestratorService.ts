import type { MemoryService } from '../memory/memoryService.js';
import type { MemoryCommandName } from '../memory/core/types.js';

export type OrchestratorRunMode = 'solo' | 'team';
export type OrchestratorRunStatus = 'active' | 'completed' | 'failed' | 'cancelled';
export type OrchestratorAgentState = 'queued' | 'working' | 'stalled' | 'done' | 'failed' | 'cancelled';
export type OrchestratorEventLevel = 'debug' | 'info' | 'warn' | 'error';
export type OrchestratorMessageStatus = 'queued' | 'delivered' | 'read';

export interface OrchestratorRun {
  id: string;
  feature: string;
  mode: OrchestratorRunMode;
  command: string;
  status: OrchestratorRunStatus;
  startedAt: string;
  completedAt: string;
  metadata: Record<string, unknown>;
}

export interface OrchestratorAgentSession {
  id: string;
  runId: string;
  agentName: string;
  capability: string;
  taskId: string;
  parentAgent: string;
  state: OrchestratorAgentState;
  turns: number;
  startedAt: string;
  lastActivityAt: string;
  completedAt: string;
  metadata: Record<string, unknown>;
}

export interface OrchestratorEvent {
  id: number;
  runId: string;
  sessionId: string;
  agentName: string;
  eventType: string;
  level: OrchestratorEventLevel;
  data: Record<string, unknown>;
  createdAt: string;
}

export interface OrchestratorAgentMessage {
  id: string;
  runId: string;
  fromAgent: string;
  toAgent: string;
  subject: string;
  body: string;
  status: OrchestratorMessageStatus;
  createdAt: string;
  readAt: string;
  metadata: Record<string, unknown>;
}

export interface OrchestratorRunSnapshot {
  run: OrchestratorRun;
  sessions: OrchestratorAgentSession[];
  events: OrchestratorEvent[];
}

interface EnsureRunInput {
  runId?: string;
  feature?: string;
  mode?: OrchestratorRunMode;
  command?: string;
  metadata?: Record<string, unknown>;
}

interface CompleteRunInput {
  runId: string;
  status?: Exclude<OrchestratorRunStatus, 'active'>;
  metadata?: Record<string, unknown>;
}

interface ListRunsInput {
  feature?: string;
  mode?: OrchestratorRunMode;
  status?: OrchestratorRunStatus;
  limit?: number;
}

interface StartAgentSessionInput {
  runId: string;
  agentName: string;
  capability?: string;
  taskId?: string;
  parentAgent?: string;
  state?: OrchestratorAgentState;
  turns?: number;
  metadata?: Record<string, unknown>;
}

interface CompleteAgentSessionInput {
  sessionId: string;
  state?: Extract<OrchestratorAgentState, 'done' | 'failed' | 'cancelled'>;
  metadata?: Record<string, unknown>;
}

interface LogEventInput {
  runId: string;
  eventType: string;
  level?: OrchestratorEventLevel;
  sessionId?: string;
  agentName?: string;
  data?: Record<string, unknown>;
}

interface SendAgentMessageInput {
  runId: string;
  fromAgent: string;
  toAgent: string;
  subject?: string;
  body?: string;
  status?: OrchestratorMessageStatus;
  metadata?: Record<string, unknown>;
}

interface ListAgentMessageInput {
  runId: string;
  fromAgent?: string;
  toAgent?: string;
  status?: OrchestratorMessageStatus;
  limit?: number;
}

export class OrchestratorService {
  private readonly memoryService: MemoryService;

  constructor(memoryService: MemoryService) {
    this.memoryService = memoryService;
  }

  async ensureRun(input: EnsureRunInput): Promise<OrchestratorRun> {
    if (input.runId) {
      return this.startRun(input);
    }

    if (input.feature?.trim()) {
      const active = await this.getActiveRun(input.feature, input.mode);
      if (active) {
        return active;
      }
    }

    return this.startRun(input);
  }

  async getActiveRun(feature?: string, mode?: OrchestratorRunMode): Promise<OrchestratorRun | null> {
    const data = await this.execute<OrchestratorRun | null>('run-active', {
      feature,
      mode,
    });
    return data ?? null;
  }

  async listRuns(input: ListRunsInput = {}): Promise<OrchestratorRun[]> {
    return this.execute<OrchestratorRun[]>('run-list', {
      feature: input.feature,
      mode: input.mode,
      status: input.status,
      limit: input.limit,
    });
  }

  async startRun(input: EnsureRunInput): Promise<OrchestratorRun> {
    return this.execute<OrchestratorRun>('run-start', {
      runId: input.runId,
      feature: input.feature,
      mode: input.mode ?? 'team',
      command: input.command ?? '',
      metadata: input.metadata ?? {},
    });
  }

  async getRun(runId: string): Promise<OrchestratorRun> {
    return this.execute<OrchestratorRun>('run-get', {
      runId,
    });
  }

  async getRunSnapshot(runId: string): Promise<OrchestratorRunSnapshot> {
    return this.execute<OrchestratorRunSnapshot>('run-snapshot', {
      runId,
    });
  }

  async completeRun(input: CompleteRunInput): Promise<OrchestratorRun> {
    return this.execute<OrchestratorRun>('run-complete', {
      runId: input.runId,
      status: input.status ?? 'completed',
      metadata: input.metadata ?? {},
    });
  }

  async startAgentSession(input: StartAgentSessionInput): Promise<OrchestratorAgentSession> {
    return this.execute<OrchestratorAgentSession>('agent-session-start', {
      runId: input.runId,
      agentName: input.agentName,
      capability: input.capability ?? '',
      taskId: input.taskId ?? '',
      parentAgent: input.parentAgent ?? '',
      state: input.state ?? 'queued',
      turns: input.turns ?? 0,
      metadata: input.metadata ?? {},
    });
  }

  async completeAgentSession(input: CompleteAgentSessionInput): Promise<OrchestratorAgentSession> {
    return this.execute<OrchestratorAgentSession>('agent-session-complete', {
      sessionId: input.sessionId,
      state: input.state ?? 'done',
      metadata: input.metadata ?? {},
    });
  }

  async logEvent(input: LogEventInput): Promise<void> {
    await this.execute('orchestrator-event', {
      runId: input.runId,
      eventType: input.eventType,
      level: input.level ?? 'info',
      sessionId: input.sessionId ?? '',
      agentName: input.agentName ?? '',
      data: input.data ?? {},
    });
  }

  async sendAgentMessage(input: SendAgentMessageInput): Promise<OrchestratorAgentMessage> {
    return this.execute<OrchestratorAgentMessage>('agent-message-send', {
      runId: input.runId,
      fromAgent: input.fromAgent,
      toAgent: input.toAgent,
      subject: input.subject ?? '',
      body: input.body ?? '',
      status: input.status ?? 'queued',
      metadata: input.metadata ?? {},
    });
  }

  async listAgentMessages(input: ListAgentMessageInput): Promise<OrchestratorAgentMessage[]> {
    return this.execute<OrchestratorAgentMessage[]>('agent-message-list', {
      runId: input.runId,
      fromAgent: input.fromAgent,
      toAgent: input.toAgent,
      status: input.status,
      limit: input.limit,
    });
  }

  async markAgentMessageRead(id: string): Promise<OrchestratorAgentMessage> {
    return this.execute<OrchestratorAgentMessage>('agent-message-read', { id });
  }

  private async execute<T = unknown>(command: MemoryCommandName, args: Record<string, unknown>): Promise<T> {
    const result = await this.memoryService.execute({
      command,
      args,
      json: true,
    });

    if (!result.ok) {
      const message = (result.error ?? result.stderr).trim() || `Orchestrator command failed: ${command}`;
      throw new Error(message);
    }

    return result.data as T;
  }
}

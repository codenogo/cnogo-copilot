import * as vscode from 'vscode';
import { WorkflowStateMachine } from '../orchestrator/workflowStateMachine.js';
import { ArtifactManager } from '../artifacts/artifactManager.js';
import { HookManager } from '../hooks/hookManager.js';
import { TokenBudgetManager } from '../budget/tokenBudgetManager.js';
import { HandoffManager } from '../orchestrator/handoffManager.js';
import { SessionTracker } from '../orchestrator/sessionTracker.js';
import { OrchestratorService } from '../orchestrator/orchestratorService.js';
import { AgentRunner } from '../orchestrator/agentRunner.js';
import { ProgressDashboard } from '../dashboard/progressDashboard.js';
import { ResponseStreamer } from './responseStreamer.js';
import type { MemoryService } from '../memory/memoryService.js';
import { handleDiscuss } from './handlers/discussHandler.js';
import { handlePlan } from './handlers/planHandler.js';
import { handleImplement } from './handlers/implementHandler.js';
import { handleVerify } from './handlers/verifyHandler.js';
import { handleReview } from './handlers/reviewHandler.js';
import { handleShip } from './handlers/shipHandler.js';
import { handleTeam } from './handlers/teamHandler.js';
import {
  handleQuick,
  handleSpawn,
  handleStatus,
  handleGraph,
  handleResume,
  handleSync,
  handleDebug,
  handleInit,
} from './handlers/lifecycleHandlers.js';
import { handleResearch } from './handlers/researchHandler.js';
import { handleDoctor } from './handlers/doctorHandler.js';

export interface CommandHandlerDeps {
  stateMachine: WorkflowStateMachine;
  artifactManager: ArtifactManager;
  hookManager: HookManager;
  budgetManager: TokenBudgetManager;
  handoffManager: HandoffManager;
  sessionTracker: SessionTracker;
  orchestratorService: OrchestratorService;
  agentRunner: AgentRunner;
  dashboard: ProgressDashboard;
  memoryService: MemoryService;
}

type CommandHandler = (
  args: string,
  streamer: ResponseStreamer,
  context: vscode.ChatContext,
  token: vscode.CancellationToken,
) => Promise<void>;

export class CommandRouter {
  private readonly handlers: Map<string, CommandHandler> = new Map();
  private readonly deps: CommandHandlerDeps;

  constructor(deps: CommandHandlerDeps) {
    this.deps = deps;
    this.registerHandlers();
  }

  async handle(
    command: string,
    args: string,
    streamer: ResponseStreamer,
    context: vscode.ChatContext,
    token: vscode.CancellationToken,
  ): Promise<void> {
    const handler = this.handlers.get(command);
    if (!handler) {
      streamer.error(`Unknown command: /${command}`);
      return;
    }
    await handler(args, streamer, context, token);
  }

  private registerHandlers(): void {
    const d = this.deps;
    this.handlers.set('discuss', (a, s, c, t) => handleDiscuss(d, a, s, c, t));
    this.handlers.set('plan', (a, s, c, t) => handlePlan(d, a, s, c, t));
    this.handlers.set('implement', (a, s, c, t) => handleImplement(d, a, s, c, t));
    this.handlers.set('verify', (a, s, c, t) => handleVerify(d, a, s, c, t));
    this.handlers.set('review', (a, s, c, t) => handleReview(d, a, s, c, t));
    this.handlers.set('ship', (a, s, c, t) => handleShip(d, a, s, c, t));
    this.handlers.set('quick', (a, s, c, t) => handleQuick(d, a, s, c, t));
    this.handlers.set('team', (a, s, c, t) => handleTeam(d, a, s, c, t));
    this.handlers.set('spawn', (a, s, c, t) => handleSpawn(d, a, s, c, t));
    this.handlers.set('status', (a, s, c, t) => handleStatus(d, a, s, c, t));
    this.handlers.set('graph', (a, s, c, t) => handleGraph(d, a, s, c, t));
    this.handlers.set('resume', (a, s, c, t) => handleResume(d, a, s, c, t));
    this.handlers.set('sync', (a, s, c, t) => handleSync(d, a, s, c, t));
    this.handlers.set('debug', (a, s, c, t) => handleDebug(d, a, s, c, t));
    this.handlers.set('init', (a, s, c, t) => handleInit(d, a, s, c, t));
    this.handlers.set('research', (a, s, c, t) => handleResearch(d, a, s, c, t));
    this.handlers.set('doctor', (a, s, c, t) => handleDoctor(d, a, s, c, t));
  }
}

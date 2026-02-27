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
export declare class CommandRouter {
    private readonly handlers;
    private readonly deps;
    constructor(deps: CommandHandlerDeps);
    handle(command: string, args: string, streamer: ResponseStreamer, context: vscode.ChatContext, token: vscode.CancellationToken): Promise<void>;
    private registerHandlers;
}

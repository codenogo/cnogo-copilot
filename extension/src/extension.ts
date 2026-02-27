import * as vscode from 'vscode';
import { registerCnogoParticipant } from './participant/cnogoParticipant.js';
import { registerAllTools } from './tools/registerTools.js';
import { WorkflowStateMachine } from './orchestrator/workflowStateMachine.js';
import { HandoffManager } from './orchestrator/handoffManager.js';
import { SessionTracker } from './orchestrator/sessionTracker.js';
import { ArtifactManager } from './artifacts/artifactManager.js';
import { HookManager } from './hooks/hookManager.js';
import { TokenBudgetManager } from './budget/tokenBudgetManager.js';
import { ProgressDashboard } from './dashboard/progressDashboard.js';
import { WorkflowConfigLoader } from './config/workflowConfigLoader.js';
import { TypeScriptMemoryService } from './memory/memoryService.js';
import { OrchestratorService } from './orchestrator/orchestratorService.js';
import { AgentRunner } from './orchestrator/agentRunner.js';

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  console.log('cnogo-copilot activating...');

  const configLoader = new WorkflowConfigLoader();
  try {
    await configLoader.load();
  } catch (error) {
    console.error(`cnogo: failed to load WORKFLOW.json, using defaults (${(error as Error).message})`);
  }

  const artifactManager = new ArtifactManager();
  const stateMachine = new WorkflowStateMachine(artifactManager);
  const hookManager = new HookManager(configLoader);
  const budgetManager = new TokenBudgetManager(configLoader);
  const handoffManager = new HandoffManager();
  const sessionTracker = new SessionTracker();
  const dashboard = new ProgressDashboard(context, stateMachine);
  const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  const memoryService = new TypeScriptMemoryService(workspaceRoot);
  const orchestratorService = new OrchestratorService(memoryService);
  const agentRunner = new AgentRunner(workspaceRoot, handoffManager);

  context.subscriptions.push({ dispose: () => memoryService.dispose() });

  const toolDisposables = registerAllTools(context, { memoryService });
  for (const d of toolDisposables) {
    context.subscriptions.push(d);
  }

  const participantDisposable = registerCnogoParticipant(
    context,
    stateMachine,
    artifactManager,
    hookManager,
    budgetManager,
    handoffManager,
    sessionTracker,
    orchestratorService,
    agentRunner,
    dashboard,
    memoryService,
  );
  context.subscriptions.push(participantDisposable);

  context.subscriptions.push(
    vscode.commands.registerCommand('cnogo.openDashboard', () => {
      dashboard.show();
    })
  );

  stateMachine.onTransition((from, to, feature) => {
    dashboard.update({ phase: to, feature });
    console.log(`cnogo: ${from} → ${to} (${feature})`);
  });

  console.log('cnogo-copilot activated');
}

export function deactivate(): void {
  console.log('cnogo-copilot deactivated');
}

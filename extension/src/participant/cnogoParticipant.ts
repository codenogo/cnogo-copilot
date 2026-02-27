import * as vscode from 'vscode';
import { CommandRouter, CommandHandlerDeps } from './commandRouter.js';
import { FollowUpProvider } from './followUpProvider.js';
import { ResponseStreamer } from './responseStreamer.js';
import { WorkflowStateMachine } from '../orchestrator/workflowStateMachine.js';
import { ArtifactManager } from '../artifacts/artifactManager.js';
import { HookManager } from '../hooks/hookManager.js';
import { TokenBudgetManager } from '../budget/tokenBudgetManager.js';
import { HandoffManager } from '../orchestrator/handoffManager.js';
import { SessionTracker } from '../orchestrator/sessionTracker.js';
import { OrchestratorService } from '../orchestrator/orchestratorService.js';
import { AgentRunner } from '../orchestrator/agentRunner.js';
import { ProgressDashboard } from '../dashboard/progressDashboard.js';
import type { MemoryService } from '../memory/memoryService.js';

export function registerCnogoParticipant(
  context: vscode.ExtensionContext,
  stateMachine: WorkflowStateMachine,
  artifactManager: ArtifactManager,
  hookManager: HookManager,
  budgetManager: TokenBudgetManager,
  handoffManager: HandoffManager,
  sessionTracker: SessionTracker,
  orchestratorService: OrchestratorService,
  agentRunner: AgentRunner,
  dashboard: ProgressDashboard,
  memoryService: MemoryService,
): vscode.Disposable {
  const deps: CommandHandlerDeps = {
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
  };

  const router = new CommandRouter(deps);
  const followUpProvider = new FollowUpProvider(stateMachine);

  const participant = vscode.chat.createChatParticipant('meridian.workflow', async (
    request: vscode.ChatRequest,
    context: vscode.ChatContext,
    stream: vscode.ChatResponseStream,
    token: vscode.CancellationToken,
  ) => {
    const streamer = new ResponseStreamer(stream);

    try {
      if (request.command) {
        await router.handle(request.command, request.prompt, streamer, context, token);
      } else {
        streamer.heading('cnogo Workflow Engine');
        streamer.markdown('Use slash commands to navigate the SDLC workflow:\n\n');
        streamer.markdown('| Phase | Command | Description |\n');
        streamer.markdown('|-------|---------|-------------|\n');
        streamer.markdown('| Discuss | `/discuss <feature>` | Start feature discussion |\n');
        streamer.markdown('| Plan | `/plan <feature>` | Create implementation plan |\n');
        streamer.markdown('| Implement | `/implement <feature> <plan>` | Execute implementation |\n');
        streamer.markdown('| Verify | `/verify <feature>` | Run verification |\n');
        streamer.markdown('| Review | `/review` | Code review |\n');
        streamer.markdown('| Ship | `/ship` | Ship to production |\n');
        streamer.markdown('\n**Quick actions:** `/quick`, `/team`, `/spawn`, `/status`, `/graph`, `/resume`, `/sync`, `/debug`, `/init`, `/research`, `/doctor`\n');

        const phase = stateMachine.getPhase();
        const feature = stateMachine.getFeature();
        if (feature) {
          streamer.markdown(`\n**Current:** Phase \`${phase}\`, Feature \`${feature}\`\n`);
        }
      }
    } catch (error) {
      streamer.error(`Error: ${(error as Error).message}`);
    }

    return {
      metadata: { command: request.command ?? '' },
    };
  });

  participant.followupProvider = followUpProvider;
  participant.iconPath = vscode.Uri.joinPath(context.extensionUri, 'icon.png');

  return participant;
}

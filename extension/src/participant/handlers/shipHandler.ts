import * as vscode from 'vscode';
import type { ResponseStreamer } from '../responseStreamer.js';
import type { CommandHandlerDeps } from '../commandRouter.js';
import { ContextArtifact } from '../../types/index.js';
import { transitionPhase } from '../utils/phase.js';
import { memory } from '../utils/memoryHelper.js';

export async function handleShip(
  deps: CommandHandlerDeps,
  _args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const feature = deps.stateMachine.getFeature();
  if (!feature) {
    streamer.error('No active feature. Run /review first.');
    return;
  }

  if (!await transitionPhase(deps, 'ship', feature, streamer)) return;

  const syncResult = await memory(deps, 'sync', {});
  await memory(deps, 'phase-set', { feature, phase: 'ship' });

  const activeRun = await deps.orchestratorService.getActiveRun(feature);
  if (activeRun) {
    try {
      await deps.orchestratorService.logEvent({
        runId: activeRun.id,
        eventType: 'ship_completed',
        agentName: 'meridian-orchestrator',
        data: { feature },
      });
      await deps.orchestratorService.completeRun({
        runId: activeRun.id,
        status: 'completed',
        metadata: { closedBy: 'ship' },
      });
    } catch {
      // Best-effort run finalization; shipping flow continues.
    }
  }

  const context = await deps.artifactManager.read<ContextArtifact>(feature, 'CONTEXT');
  if (context) {
    await deps.artifactManager.write(feature, 'CONTEXT', {
      ...context,
      status: 'shipped',
    });
  }

  streamer.heading(`Shipping: ${feature}`);
  streamer.markdown('Memory export/sync executed and feature phase advanced to ship.\n\n');
  streamer.code('json', JSON.stringify(syncResult, null, 2));
  streamer.progress('Ship flow completed');

  await deps.stateMachine.transition('idle');
}

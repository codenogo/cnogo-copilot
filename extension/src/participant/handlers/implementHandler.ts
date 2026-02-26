import * as vscode from 'vscode';
import type { ResponseStreamer } from '../responseStreamer.js';
import type { CommandHandlerDeps } from '../commandRouter.js';
import { PlanArtifact, SummaryArtifact } from '../../types/index.js';
import { isValidFeatureSlug, parsePlanNumber } from '../utils/arguments.js';
import { transitionPhase } from '../utils/phase.js';
import { memory } from '../utils/memoryHelper.js';

export async function handleImplement(
  deps: CommandHandlerDeps,
  args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const parts = args.trim().split(/\s+/).filter(Boolean);
  const feature = parts[0] || deps.stateMachine.getFeature();
  const planNumber = parsePlanNumber(parts[1]);

  if (!feature || !isValidFeatureSlug(feature)) {
    streamer.error('Usage: /implement <feature-slug> [plan-number]');
    return;
  }
  if (planNumber === null) {
    streamer.error('Invalid plan number. Use an integer between 1 and 99.');
    return;
  }

  const plan = await deps.artifactManager.read<PlanArtifact>(feature, 'PLAN', planNumber);
  if (!plan) {
    streamer.error(`Missing PLAN artifact for ${feature} plan ${planNumber}. Run /plan first.`);
    return;
  }

  if (!await transitionPhase(deps, 'implement', feature, streamer, { guardPlanNumber: planNumber })) return;

  const taskResults: SummaryArtifact['tasks'] = [];
  for (const task of plan.tasks) {
    await memory(deps, 'claim', { id: task.memoryId, actor: 'implementer' });
    await memory(deps, 'report-done', { id: task.memoryId, actor: 'implementer' });

    taskResults.push({
      taskId: task.memoryId,
      title: task.name,
      state: 'done',
      attempt: 1,
      actor: 'implementer',
      worktree: null,
    });
  }

  const runId = `run-${Date.now().toString(36)}`;
  const summary: SummaryArtifact = {
    schemaVersion: 2,
    feature,
    planNumber,
    runId,
    generatedAt: new Date().toISOString(),
    status: 'completed',
    tasks: taskResults,
  };

  const writeResult = await deps.artifactManager.write(feature, 'SUMMARY', summary, planNumber);
  if (!writeResult.ok) {
    streamer.error(`Failed to write SUMMARY artifact: ${writeResult.errors?.join('; ')}`);
    return;
  }

  await memory(deps, 'phase-set', { feature, phase: 'implement' });

  streamer.heading(`Implementing: ${feature}`);
  streamer.markdown(`Executed lifecycle for ${taskResults.length} task(s): claim -> report-done.\n\n`);
  streamer.artifact('SUMMARY', `Wrote ${String(planNumber).padStart(2, '0')}-SUMMARY.json`);
  streamer.progress('Implementation lifecycle completed');
}

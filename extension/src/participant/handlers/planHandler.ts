import * as vscode from 'vscode';
import type { ResponseStreamer } from '../responseStreamer.js';
import type { CommandHandlerDeps } from '../commandRouter.js';
import { ContextArtifact, PlanArtifact } from '../../types/index.js';
import { isValidFeatureSlug, parsePlanNumber } from '../utils/arguments.js';
import { transitionPhase } from '../utils/phase.js';
import { memory } from '../utils/memoryHelper.js';
import { generatePlanArtifact, ensurePlanTaskMemoryLinks } from '../utils/planUtils.js';

export async function handlePlan(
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
    streamer.error('Usage: /plan <feature-slug> [plan-number]');
    return;
  }
  if (planNumber === null) {
    streamer.error('Invalid plan number. Use an integer between 1 and 99.');
    return;
  }

  const context = await deps.artifactManager.read<ContextArtifact>(feature, 'CONTEXT');
  if (!context) {
    streamer.error(`Missing CONTEXT artifact for ${feature}. Run /discuss first.`);
    return;
  }

  if (!await transitionPhase(deps, 'plan', feature, streamer)) return;

  const existingPlan = await deps.artifactManager.read<PlanArtifact>(feature, 'PLAN', planNumber);
  let planArtifact: PlanArtifact;
  let createdTasks = 0;
  let wrotePlan = false;

  if (existingPlan) {
    const ensured = await ensurePlanTaskMemoryLinks(deps, feature, planNumber, context.memoryEpicId, existingPlan);
    planArtifact = ensured.plan;
    createdTasks = ensured.created;
    if (createdTasks > 0) {
      const rewrite = await deps.artifactManager.write(feature, 'PLAN', planArtifact, planNumber);
      if (!rewrite.ok) {
        streamer.error(`Failed to update PLAN artifact: ${rewrite.errors?.join('; ')}`);
        return;
      }
      wrotePlan = true;
    }
  } else {
    planArtifact = await generatePlanArtifact(deps, feature, planNumber, context.memoryEpicId);
    const writeResult = await deps.artifactManager.write(feature, 'PLAN', planArtifact, planNumber);
    if (!writeResult.ok) {
      streamer.error(`Failed to write PLAN artifact: ${writeResult.errors?.join('; ')}`);
      return;
    }
    wrotePlan = true;
    createdTasks = planArtifact.tasks.length;
  }

  await memory(deps, 'phase-set', { feature, phase: 'plan' });
  await deps.artifactManager.write(feature, 'CONTEXT', { ...context, status: 'planned' });

  streamer.heading(`Planning: ${feature}`);
  streamer.markdown(
    `Plan ${String(planNumber).padStart(2, '0')} ready with ${planArtifact.tasks.length} task(s). `
    + `Memory tasks created this run: ${createdTasks}. `
    + `${wrotePlan ? 'Artifact written.' : 'Existing artifact reused.'}\n\n`
  );
  for (const task of planArtifact.tasks) {
    streamer.markdown(`- ${task.memoryId}: ${task.name}\n`);
  }
  streamer.artifact('PLAN', `Wrote ${String(planNumber).padStart(2, '0')}-PLAN.json`);
  streamer.progress('Plan generated and memory tasks created');
}

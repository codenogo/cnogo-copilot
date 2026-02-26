import * as vscode from 'vscode';
import type { ResponseStreamer } from '../responseStreamer.js';
import type { CommandHandlerDeps } from '../commandRouter.js';
import { PlanArtifact } from '../../types/index.js';
import { isValidFeatureSlug, parsePlanNumber } from '../utils/arguments.js';
import { transitionPhase, getWorkspaceRoot } from '../utils/phase.js';
import { memory } from '../utils/memoryHelper.js';

export async function handleTeam(
  deps: CommandHandlerDeps,
  args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const parts = args.trim().split(/\s+/).filter(Boolean);
  const subcommand = parts[0];
  const feature = parts[1] || deps.stateMachine.getFeature();
  const planNumber = parsePlanNumber(parts[2]);

  if (subcommand !== 'implement' || !feature) {
    streamer.error('Usage: /team implement <feature-slug> [plan-number]');
    return;
  }
  if (!isValidFeatureSlug(feature)) {
    streamer.error('Invalid feature slug. Use only letters, numbers, ".", "_" or "-".');
    return;
  }
  if (planNumber === null) {
    streamer.error('Invalid plan number. Use an integer between 1 and 99.');
    return;
  }

  const plan = await deps.artifactManager.read<PlanArtifact>(feature, 'PLAN', planNumber);
  if (!plan) {
    streamer.error(`Missing PLAN artifact for ${feature}.`);
    return;
  }

  if (!await transitionPhase(deps, 'implement', feature, streamer)) return;

  const runId = `team-${Date.now().toString(36)}`;
  const workspaceRoot = getWorkspaceRoot();
  const tasks = plan.tasks.map((task, index) => ({
    issueId: task.memoryId,
    branch: `team/${feature}/${task.memoryId}`,
    worktreePath: `${workspaceRoot}/.cnogo/worktrees/${runId}/${task.memoryId}`,
    mergeOrder: index,
  }));

  const setup = await memory(deps, 'session-setup', {
    runId,
    feature,
    baseBranch: 'HEAD',
    targetBranch: 'HEAD',
    tasks,
  });

  const merge = await memory(deps, 'session-merge', { runId });
  const status = await memory(deps, 'session-status', { runId });

  streamer.heading(`Team Implementation: ${feature}`);
  streamer.markdown(`Run ID: \`${runId}\`\n\n`);
  streamer.code('json', JSON.stringify({ setup, merge, status }, null, 2));
  streamer.progress('Team session orchestration executed');
}

import * as vscode from 'vscode';
import type { ResponseStreamer } from '../responseStreamer.js';
import type { CommandHandlerDeps } from '../commandRouter.js';
import { PlanArtifact, VerifyArtifact } from '../../types/index.js';
import { isValidFeatureSlug, parsePlanNumber } from '../utils/arguments.js';
import { transitionPhase, getWorkspaceRoot } from '../utils/phase.js';
import { memory } from '../utils/memoryHelper.js';
import { detectLatestPlanNumber } from '../utils/planUtils.js';
import { runCommand } from '../utils/commands.js';

export async function handleVerify(
  deps: CommandHandlerDeps,
  args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const parts = args.trim().split(/\s+/).filter(Boolean);
  const currentFeature = deps.stateMachine.getFeature();
  let targetFeature = currentFeature;
  let planToken: string | undefined;

  if (parts.length > 0) {
    if (isValidFeatureSlug(parts[0])) {
      targetFeature = parts[0];
      planToken = parts[1];
    } else if (/^\d+$/.test(parts[0]) && currentFeature) {
      planToken = parts[0];
    } else {
      streamer.error('Usage: /verify <feature-slug> [plan-number]');
      return;
    }
  }

  if (!targetFeature || !isValidFeatureSlug(targetFeature)) {
    streamer.error('Usage: /verify <feature-slug> [plan-number]');
    return;
  }

  let planNumber: number;
  if (planToken) {
    const parsed = parsePlanNumber(planToken);
    if (parsed === null) {
      streamer.error('Invalid plan number. Use an integer between 1 and 99.');
      return;
    }
    planNumber = parsed;
  } else {
    planNumber = await detectLatestPlanNumber(deps.artifactManager, targetFeature) ?? 1;
  }

  if (!await transitionPhase(deps, 'verify', targetFeature, streamer, { guardPlanNumber: planNumber })) return;

  const workspaceRoot = getWorkspaceRoot();
  const plan = await deps.artifactManager.read<PlanArtifact>(targetFeature, 'PLAN', planNumber);
  const commands = new Set<string>();

  if (plan) {
    for (const task of plan.tasks) {
      for (const cmd of task.verify) {
        commands.add(cmd);
      }
    }
  }

  if (commands.size === 0) {
    commands.add('npm test --silent');
  }

  const evidence: VerifyArtifact['evidence'] = [];
  for (const cmd of commands) {
    const result = await runCommand(cmd, workspaceRoot);
    evidence.push({
      command: result.command,
      result: result.result,
      output: result.output,
    });
  }

  const pass = evidence.every((entry) => entry.result === 'pass');
  const verifyArtifact: VerifyArtifact = {
    schemaVersion: 2,
    feature: targetFeature,
    generatedAt: new Date().toISOString(),
    result: pass ? 'pass' : 'fail',
    evidence,
  };

  const writeResult = await deps.artifactManager.write(targetFeature, 'VERIFY', verifyArtifact);
  if (!writeResult.ok) {
    streamer.error(`Failed to write VERIFY artifact: ${writeResult.errors?.join('; ')}`);
    return;
  }

  await memory(deps, 'phase-set', { feature: targetFeature, phase: 'verify' });

  streamer.heading(`Verifying: ${targetFeature}`);
  streamer.markdown(`Plan ${String(planNumber).padStart(2, '0')} — executed ${evidence.length} verify command(s). Result: **${verifyArtifact.result.toUpperCase()}**\n\n`);
  streamer.artifact('VERIFY', 'Wrote VERIFICATION.json with command evidence');
  streamer.progress('Verification completed');
}

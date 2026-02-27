import * as vscode from 'vscode';
import type { ResponseStreamer } from '../responseStreamer.js';
import type { CommandHandlerDeps } from '../commandRouter.js';
import { ReviewArtifact, VerifyArtifact } from '../../types/index.js';
import { transitionPhase } from '../utils/phase.js';
import { memory } from '../utils/memoryHelper.js';

export async function handleReview(
  deps: CommandHandlerDeps,
  _args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const feature = deps.stateMachine.getFeature();
  if (!feature) {
    streamer.error('No active feature. Run /verify first.');
    return;
  }

  if (!await transitionPhase(deps, 'review', feature, streamer)) return;

  const verify = await deps.artifactManager.read<VerifyArtifact>(feature, 'VERIFY');
  if (!verify) {
    streamer.error('Missing VERIFY artifact. Run /verify first.');
    return;
  }

  const passed = verify.result === 'pass';
  /**
   * Automated review artifact: pass/fail verdict based on verify command results.
   * This is not a human code review — it reflects whether the automated checks passed.
   */
  const review: ReviewArtifact = {
    schemaVersion: 2,
    feature,
    generatedAt: new Date().toISOString(),
    stage1: {
      status: passed ? 'pass' : 'fail',
      findings: passed
        ? []
        : [{ file: 'N/A', severity: 'error', message: 'Verification failed; fix failing checks before ship.' }],
    },
    stage2: {
      status: passed ? 'pass' : 'fail',
      score: passed ? 12 : 4,
      findings: [],
    },
    decision: passed ? 'pass' : 'fail',
    blockingReasons: passed ? [] : ['Verification checks failed'],
  };

  const writeResult = await deps.artifactManager.write(feature, 'REVIEW', review);
  if (!writeResult.ok) {
    streamer.error(`Failed to write REVIEW artifact: ${writeResult.errors?.join('; ')}`);
    return;
  }

  await memory(deps, 'phase-set', { feature, phase: 'review' });

  streamer.heading(`Reviewing: ${feature}`);
  streamer.markdown(`Review decision: **${review.decision.toUpperCase()}**\n\n`);
  streamer.artifact('REVIEW', 'Wrote REVIEW.json');
  streamer.progress('Review completed');
}

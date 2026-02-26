import * as vscode from 'vscode';
import type { ResponseStreamer } from '../responseStreamer.js';
import type { CommandHandlerDeps } from '../commandRouter.js';
import { ContextArtifact } from '../../types/index.js';
import { parseFeatureArgs, isValidFeatureSlug } from '../utils/arguments.js';
import { transitionPhase } from '../utils/phase.js';
import { memory, ensureEpic } from '../utils/memoryHelper.js';

export async function handleDiscuss(
  deps: CommandHandlerDeps,
  args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const { feature, rest } = parseFeatureArgs(args);
  if (!feature) {
    streamer.error('Usage: /discuss <feature-slug> [title]');
    return;
  }
  if (!isValidFeatureSlug(feature)) {
    streamer.error('Invalid feature slug. Use only letters, numbers, ".", "_" or "-".');
    return;
  }

  if (!await transitionPhase(deps, 'discuss', feature, streamer)) return;

  const title = rest.trim() || `Feature: ${feature}`;
  const epicId = await ensureEpic(deps, feature, title);
  await memory(deps, 'phase-set', { feature, phase: 'discuss' });

  const contextArtifact: ContextArtifact = {
    schemaVersion: 2,
    feature,
    title,
    discussedAt: new Date().toISOString(),
    memoryEpicId: epicId,
    status: 'discussed',
    decisions: [],
    requirements: [],
    constraints: [],
    outOfScope: [],
  };

  const writeResult = await deps.artifactManager.write(feature, 'CONTEXT', contextArtifact);
  if (!writeResult.ok) {
    streamer.error(`Failed to write CONTEXT artifact: ${writeResult.errors?.join('; ')}`);
    return;
  }

  streamer.heading(`Discussing: ${feature}`);
  streamer.markdown(`Epic created/loaded: \`${epicId}\`\n\n`);
  streamer.artifact('CONTEXT', 'Created CONTEXT.json with epic linkage');
  streamer.progress('Discussion context initialized');
}

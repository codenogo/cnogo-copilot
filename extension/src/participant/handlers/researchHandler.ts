import * as vscode from 'vscode';
import type { ResponseStreamer } from '../responseStreamer.js';
import type { CommandHandlerDeps } from '../commandRouter.js';
import { getWorkspaceRoot } from '../utils/phase.js';

export async function handleResearch(
  _deps: CommandHandlerDeps,
  args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const topic = args.trim();
  if (!topic) {
    streamer.error('Usage: /research <topic>');
    return;
  }

  const workspaceRoot = getWorkspaceRoot();
  const slug = topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 64) || `research-${Date.now().toString(36)}`;

  const dir = vscode.Uri.file(`${workspaceRoot}/docs/planning/work/research/${slug}`);
  await vscode.workspace.fs.createDirectory(dir);

  const timestamp = new Date().toISOString();
  const md = [
    `# Research: ${topic}`,
    '',
    `- Timestamp: ${timestamp}`,
    '- Status: initialized',
    '',
    '## Sources',
    '- TODO',
    '',
    '## Notes',
    '- TODO',
    '',
  ].join('\n');

  const json = {
    schemaVersion: 1,
    topic,
    slug,
    timestamp,
    mode: 'local',
    sources: [],
    summary: [],
    recommendation: '',
  };

  await vscode.workspace.fs.writeFile(
    vscode.Uri.file(`${workspaceRoot}/docs/planning/work/research/${slug}/RESEARCH.md`),
    Buffer.from(md, 'utf-8'),
  );
  await vscode.workspace.fs.writeFile(
    vscode.Uri.file(`${workspaceRoot}/docs/planning/work/research/${slug}/RESEARCH.json`),
    Buffer.from(`${JSON.stringify(json, null, 2)}\n`, 'utf-8'),
  );

  streamer.heading(`Research: ${topic}`);
  streamer.markdown(`Initialized research artifacts at \`docs/planning/work/research/${slug}\`.\n`);
  streamer.progress('Research scaffold created');
}

import * as vscode from 'vscode';
import { spawnSync } from 'node:child_process';
import { ArtifactValidator } from '../../artifacts/artifactValidator.js';
import type { ResponseStreamer } from '../responseStreamer.js';
import type { CommandHandlerDeps } from '../commandRouter.js';
import { transitionPhase, getWorkspaceRoot } from '../utils/phase.js';
import { memory } from '../utils/memoryHelper.js';

export async function handleQuick(
  deps: CommandHandlerDeps,
  args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const title = args.trim();
  if (!title) {
    streamer.error('Usage: /quick <task description>');
    return;
  }

  const feature = `quick-${Date.now().toString(36)}`;
  if (!await transitionPhase(deps, 'implement', feature, streamer)) return;

  const issue = await memory(deps, 'create', {
    title,
    type: 'quick',
    feature,
    phase: 'implement',
    labels: ['quick'],
  }) as { id: string };

  await memory(deps, 'claim', { id: issue.id, actor: 'implementer' });
  await memory(deps, 'report-done', { id: issue.id, actor: 'implementer' });
  await memory(deps, 'close', { id: issue.id, reason: 'completed', actor: 'leader' });

  streamer.heading('Quick Task Executed');
  streamer.markdown(`Created and completed quick issue \`${issue.id}\`.\n\n`);
  streamer.progress('Quick lifecycle complete');
}

export async function handleSpawn(
  deps: CommandHandlerDeps,
  args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const parts = args.trim().split(/\s+/).filter(Boolean);
  const specialization = parts[0];
  const task = parts.slice(1).join(' ');

  if (!specialization || !task) {
    streamer.error('Usage: /spawn <specialization> <task description>');
    return;
  }

  const selected = deps.handoffManager.selectAgent(
    specialization === 'debug' ? 'debug'
      : specialization === 'review' ? 'review'
        : specialization === 'plan' ? 'plan'
          : specialization === 'resolve' ? 'resolve'
            : 'implement'
  );

  const handoffId = deps.handoffManager.recordHandoff(
    'meridian-orchestrator',
    selected,
    task,
    { specialization },
  );

  streamer.heading(`Spawned: ${selected}`);
  streamer.markdown(`Recorded handoff \`${handoffId}\` for task: ${task}\n`);
  streamer.progress('Specialist handoff recorded');
}

export async function handleStatus(
  deps: CommandHandlerDeps,
  _args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const phase = deps.stateMachine.getPhase();
  const feature = deps.stateMachine.getFeature();

  const stats = await memory(deps, 'stats', feature ? { feature } : {});
  const prime = await memory(deps, 'prime', feature ? { feature, limit: 5 } : { limit: 5 }, false);

  streamer.heading('Workflow Status');
  streamer.markdown(`**Phase:** ${phase}\n`);
  streamer.markdown(`**Feature:** ${feature ?? 'none'}\n\n`);
  streamer.code('json', JSON.stringify(stats, null, 2));
  streamer.markdown('\n');
  streamer.markdown(typeof prime === 'string' ? prime : JSON.stringify(prime, null, 2));

  const suggestion = deps.stateMachine.getSuggestedNextCommand();
  if (suggestion) {
    streamer.markdown(`\n**Suggested next:** \`${suggestion}\`\n`);
  }
}

export async function handleResume(
  deps: CommandHandlerDeps,
  _args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const feature = deps.stateMachine.getFeature();
  const checkpoint = await memory(deps, 'checkpoint', feature ? { feature } : {});
  const reconciled = await memory(deps, 'session-reconcile', {});

  streamer.heading('Workflow Resume');
  streamer.markdown('Reconciled session state and loaded checkpoint from memory backend.\n\n');
  streamer.code('json', JSON.stringify({ checkpoint, reconciled }, null, 2));
  streamer.progress('Resume data loaded');
}

export async function handleSync(
  deps: CommandHandlerDeps,
  _args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const synced = await memory(deps, 'sync', {});
  streamer.heading('Memory Sync');
  streamer.markdown('Exported memory data and staged `.cnogo/issues.jsonl`.\n\n');
  streamer.code('json', JSON.stringify(synced, null, 2));
  streamer.progress('Sync completed');
}

export async function handleDebug(
  deps: CommandHandlerDeps,
  args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const summary = args.trim();
  if (!summary) {
    streamer.error('Usage: /debug <error description or file:line>');
    return;
  }

  const feature = deps.stateMachine.getFeature() ?? `debug-${Date.now().toString(36)}`;
  const issue = await memory(deps, 'create', {
    title: `Debug: ${summary}`,
    description: summary,
    type: 'bug',
    feature,
    phase: 'implement',
    labels: ['debug'],
  }) as { id: string };

  streamer.heading('Debug Investigation');
  streamer.markdown(`Created bug issue \`${issue.id}\` for investigation.\n`);
  streamer.progress('Debugger task registered in memory');
}

export async function handleInit(
  deps: CommandHandlerDeps,
  _args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const workspaceRoot = getWorkspaceRoot();
  const init = await memory(deps, 'init', {});

  const featureDir = vscode.Uri.file(`${workspaceRoot}/docs/planning/work/features`);
  const quickDir = vscode.Uri.file(`${workspaceRoot}/docs/planning/work/quick`);
  const researchDir = vscode.Uri.file(`${workspaceRoot}/docs/planning/work/research`);

  await vscode.workspace.fs.createDirectory(featureDir);
  await vscode.workspace.fs.createDirectory(quickDir);
  await vscode.workspace.fs.createDirectory(researchDir);

  streamer.heading('Workspace Initialization');
  streamer.markdown('Initialized memory backend and workflow directories.\n\n');
  streamer.code('json', JSON.stringify(init, null, 2));
  streamer.progress('Initialization complete');
}

export async function handleResearch(
  deps: CommandHandlerDeps,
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

  await vscode.workspace.fs.writeFile(vscode.Uri.file(`${workspaceRoot}/docs/planning/work/research/${slug}/RESEARCH.md`), Buffer.from(md, 'utf-8'));
  await vscode.workspace.fs.writeFile(vscode.Uri.file(`${workspaceRoot}/docs/planning/work/research/${slug}/RESEARCH.json`), Buffer.from(`${JSON.stringify(json, null, 2)}\n`, 'utf-8'));

  streamer.heading(`Research: ${topic}`);
  streamer.markdown(`Initialized research artifacts at \`docs/planning/work/research/${slug}\`.\n`);
  streamer.progress('Research scaffold created');
}

export async function handleDoctor(
  deps: CommandHandlerDeps,
  _args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const workspaceRoot = getWorkspaceRoot();

  const checks: Array<{ name: string; ok: boolean; detail: string }> = [];

  const memoryHealth = deps.memoryService.health();
  checks.push({
    name: 'Memory backend',
    ok: memoryHealth.ok === true,
    detail: memoryHealth.ok === true
      ? `db=${String(memoryHealth.dbPath ?? '')} schema=${String(memoryHealth.schemaVersion ?? '')} integrity=${String(memoryHealth.integrity ?? '')}`
      : String(memoryHealth.error ?? 'unhealthy'),
  });

  const workflowPath = vscode.Uri.file(`${workspaceRoot}/docs/planning/WORKFLOW.json`);
  let workflowOk = false;
  try {
    await vscode.workspace.fs.stat(workflowPath);
    workflowOk = true;
  } catch {
    workflowOk = false;
  }
  checks.push({
    name: 'WORKFLOW.json',
    ok: workflowOk,
    detail: workflowOk ? 'present' : 'missing',
  });

  const gitStatus = spawnSync('git', ['status', '--porcelain'], { cwd: workspaceRoot, encoding: 'utf-8' });
  checks.push({
    name: 'Git status',
    ok: (gitStatus.status ?? 1) === 0,
    detail: (gitStatus.status ?? 1) === 0
      ? (gitStatus.stdout.trim() ? 'dirty working tree' : 'clean working tree')
      : (gitStatus.stderr.trim() || 'git unavailable'),
  });

  const schemaChecks = validateArtifactSchemas();
  checks.push({
    name: 'Artifact schemas',
    ok: schemaChecks.ok,
    detail: schemaChecks.detail,
  });

  streamer.heading('Health Check');
  for (const check of checks) {
    streamer.markdown(`- [${check.ok ? 'x' : ' '}] ${check.name}: ${check.detail}\n`);
  }

  streamer.progress('Health checks completed');
}

function validateArtifactSchemas(): { ok: boolean; detail: string } {
  try {
    const validator = new ArtifactValidator();
    const types = ['CONTEXT', 'PLAN', 'SUMMARY', 'VERIFY', 'REVIEW', 'WORKFLOW'] as const;
    const missing = types.filter((type) => {
      const result = validator.validate(type, {});
      return (result.errors ?? []).some((error) => error.startsWith('Unknown artifact type:'));
    });

    if (missing.length > 0) {
      return {
        ok: false,
        detail: `missing schema validators: ${missing.join(', ')}`,
      };
    }

    return {
      ok: true,
      detail: `loaded ${types.length} schema definitions`,
    };
  } catch (error) {
    return {
      ok: false,
      detail: `schema load error: ${(error as Error).message}`,
    };
  }
}

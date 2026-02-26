import * as vscode from 'vscode';
import { spawnSync } from 'node:child_process';
import { ArtifactValidator } from '../../artifacts/artifactValidator.js';
import type { ResponseStreamer } from '../responseStreamer.js';
import type { CommandHandlerDeps } from '../commandRouter.js';
import { getWorkspaceRoot } from '../utils/phase.js';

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

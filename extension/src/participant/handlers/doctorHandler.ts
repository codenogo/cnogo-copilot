import * as vscode from 'vscode';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ArtifactValidator } from '../../artifacts/artifactValidator.js';

const execFileAsync = promisify(execFile);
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

  const checkpointLatest = await deps.memoryService.execute({
    command: 'checkpoint-latest',
    args: {},
    json: true,
  });
  if (!checkpointLatest.ok) {
    checks.push({
      name: 'Recovery checkpoint',
      ok: false,
      detail: (checkpointLatest.error ?? checkpointLatest.stderr) || 'unavailable',
    });
  } else {
    const checkpoint = (checkpointLatest.data ?? null) as {
      id?: number;
      createdAt?: string;
      step?: string;
      feature?: string;
    } | null;
    if (!checkpoint) {
      checks.push({
        name: 'Recovery checkpoint',
        ok: true,
        detail: 'no checkpoints recorded yet',
      });
    } else {
      const createdAt = checkpoint.createdAt ? new Date(checkpoint.createdAt).getTime() : NaN;
      const ageMinutes = Number.isFinite(createdAt)
        ? Math.max(0, Math.floor((Date.now() - createdAt) / 60_000))
        : null;
      checks.push({
        name: 'Recovery checkpoint',
        ok: true,
        detail: [
          `id=${String(checkpoint.id ?? '')}`,
          `step=${String(checkpoint.step ?? '')}`,
          `feature=${String(checkpoint.feature ?? '')}`,
          ageMinutes === null ? 'age=unknown' : `age=${ageMinutes}m`,
        ].join(' '),
      });
    }
  }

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

  try {
    const { stdout: gitStdout } = await execFileAsync('git', ['status', '--porcelain'], { cwd: workspaceRoot });
    checks.push({
      name: 'Git status',
      ok: true,
      detail: gitStdout.trim() ? 'dirty working tree' : 'clean working tree',
    });
  } catch (gitErr) {
    checks.push({
      name: 'Git status',
      ok: false,
      detail: gitErr instanceof Error ? gitErr.message : 'git unavailable',
    });
  }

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

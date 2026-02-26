import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { TypeScriptMemoryService } from '../../extension/src/memory/memoryService.js';

const workspaces: string[] = [];

function createWorkspace(): string {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'cnogo-memory-integration-'));
  workspaces.push(workspace);
  return workspace;
}

function initGitRepo(workspace: string): void {
  spawnSync('git', ['init', '-q'], { cwd: workspace });
  spawnSync('git', ['config', 'user.email', 'test@example.com'], { cwd: workspace });
  spawnSync('git', ['config', 'user.name', 'Test User'], { cwd: workspace });
  fs.writeFileSync(path.join(workspace, 'README.md'), '# test\n', 'utf-8');
  spawnSync('git', ['add', 'README.md'], { cwd: workspace });
  spawnSync('git', ['commit', '-m', 'init', '-q'], { cwd: workspace });
}

function runGit(workspace: string, args: string[]): { status: number; stdout: string; stderr: string } {
  const result = spawnSync('git', args, { cwd: workspace, encoding: 'utf-8' });
  return {
    status: result.status ?? (result.error ? 1 : 0),
    stdout: result.stdout?.trim() ?? '',
    stderr: result.stderr?.trim() ?? (result.error?.message ?? ''),
  };
}

function mustGit(workspace: string, args: string[]): { stdout: string; stderr: string } {
  const result = runGit(workspace, args);
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  }
  return { stdout: result.stdout, stderr: result.stderr };
}

afterEach(() => {
  while (workspaces.length > 0) {
    const workspace = workspaces.pop();
    if (workspace) {
      fs.rmSync(workspace, { recursive: true, force: true });
    }
  }
});

describe('Memory Backend Integration', () => {
  it('supports prime, stats, and ready outputs with TS backend', async () => {
    const workspace = createWorkspace();
    const service = new TypeScriptMemoryService(workspace);

    await service.execute({ command: 'init', json: true });

    await service.execute({
      command: 'create',
      json: true,
      args: {
        title: 'Prime smoke task',
        type: 'task',
        feature: 'prime-smoke',
      },
    });

    const prime = await service.execute({ command: 'prime', args: { feature: 'prime-smoke' }, json: false });
    expect(prime.ok).toBe(true);
    expect(prime.stdout).toContain('# Memory Prime');

    const stats = await service.execute({ command: 'stats', args: { feature: 'prime-smoke' }, json: true });
    expect(stats.ok).toBe(true);
    expect(stats.data).toMatchObject({ total: 1, open: 1 });

    const ready = await service.execute({ command: 'ready', args: { feature: 'prime-smoke' }, json: true });
    expect(ready.ok).toBe(true);
    expect((ready.data as Array<unknown>).length).toBe(1);

    service.dispose();
  });

  it('scopes stats and graph by feature', async () => {
    const workspace = createWorkspace();
    const service = new TypeScriptMemoryService(workspace);
    await service.execute({ command: 'init', json: true });

    const a = await service.execute({
      command: 'create',
      json: true,
      args: { title: 'f1 task', type: 'task', feature: 'f1' },
    });
    const b = await service.execute({
      command: 'create',
      json: true,
      args: { title: 'f2 task A', type: 'task', feature: 'f2' },
    });
    const c = await service.execute({
      command: 'create',
      json: true,
      args: { title: 'f2 task B', type: 'task', feature: 'f2' },
    });

    await service.execute({
      command: 'add-dep',
      json: true,
      args: {
        issueId: (b.data as any).id,
        dependsOnId: (c.data as any).id,
      },
    });

    const statsF1 = await service.execute({ command: 'stats', args: { feature: 'f1' }, json: true });
    expect(statsF1.ok).toBe(true);
    expect(statsF1.data).toMatchObject({ total: 1, open: 1 });

    const graphF1 = await service.execute({ command: 'graph', args: { feature: 'f1' }, json: true });
    expect(graphF1.ok).toBe(true);
    const graph = graphF1.data as { nodes: Array<{ id: string }>; edges: Array<unknown> };
    expect(graph.nodes).toHaveLength(1);
    expect(graph.nodes[0].id).toBe((a.data as any).id);
    expect(graph.edges).toHaveLength(0);

    service.dispose();
  });

  it('returns closed issues when status=closed filter is requested', async () => {
    const workspace = createWorkspace();
    const service = new TypeScriptMemoryService(workspace);
    await service.execute({ command: 'init', json: true });

    const created = await service.execute({
      command: 'create',
      json: true,
      args: { title: 'close me', type: 'task', feature: 'f-closed' },
    });
    const id = (created.data as { id: string }).id;
    await service.execute({ command: 'close', json: true, args: { id, reason: 'completed', actor: 'leader' } });

    const closed = await service.execute({
      command: 'list',
      json: true,
      args: { status: 'closed', feature: 'f-closed' },
    });

    expect(closed.ok).toBe(true);
    expect(closed.data).toMatchObject([{ id, status: 'closed' }]);

    service.dispose();
  });

  it('accepts numeric feature values by coercing them to string', async () => {
    const workspace = createWorkspace();
    const service = new TypeScriptMemoryService(workspace);
    await service.execute({ command: 'init', json: true });

    const created = await service.execute({
      command: 'create',
      json: true,
      args: { title: 'numeric feature', feature: 123 as unknown as string },
    });

    expect(created.ok).toBe(true);
    expect(created.data).toMatchObject({ feature: '123' });

    const listed = await service.execute({
      command: 'list',
      json: true,
      args: { feature: 123 as unknown as string },
    });
    expect(listed.ok).toBe(true);
    expect((listed.data as Array<{ feature: string }>)[0]?.feature).toBe('123');

    service.dispose();
  });

  it('fails sync outside git repositories', async () => {
    const workspace = createWorkspace();
    const service = new TypeScriptMemoryService(workspace);
    await service.execute({ command: 'init', json: true });

    const sync = await service.execute({ command: 'sync', json: true });
    expect(sync.ok).toBe(false);
    expect(sync.exitCode).toBe(1);
    expect(sync.error).toContain('git add failed');

    service.dispose();
  });

  it('creates branches and worktrees during session setup in git repos', async () => {
    const workspace = createWorkspace();
    initGitRepo(workspace);
    const service = new TypeScriptMemoryService(workspace);
    await service.execute({ command: 'init', json: true });

    const issue = await service.execute({
      command: 'create',
      json: true,
      args: { title: 'session task', type: 'task', feature: 'session-feature' },
    });
    const issueId = (issue.data as any).id as string;

    const worktreePath = path.join(workspace, '.cnogo', 'worktrees', 'run-1', issueId);
    const setup = await service.execute({
      command: 'session-setup',
      json: true,
      args: {
        runId: 'run-1',
        feature: 'session-feature',
        tasks: [{ issueId, branch: `team/session/${issueId}`, worktreePath, mergeOrder: 0 }],
      },
    });

    expect(setup.ok).toBe(true);
    expect(fs.existsSync(worktreePath)).toBe(true);
    const branch = spawnSync('git', ['show-ref', '--verify', `refs/heads/team/session/${issueId}`], { cwd: workspace });
    expect(branch.status).toBe(0);

    service.dispose();
  });

  it('merges into the configured target branch', async () => {
    const workspace = createWorkspace();
    initGitRepo(workspace);
    const defaultBranch = mustGit(workspace, ['rev-parse', '--abbrev-ref', 'HEAD']).stdout;
    const targetBranch = 'target-main';

    mustGit(workspace, ['checkout', '-q', '-b', 'feature-task']);
    fs.writeFileSync(path.join(workspace, 'README.md'), 'feature change\n', 'utf-8');
    mustGit(workspace, ['add', 'README.md']);
    mustGit(workspace, ['commit', '-m', 'feature change', '-q']);

    mustGit(workspace, ['checkout', '-q', '-b', targetBranch, 'HEAD~1']);
    mustGit(workspace, ['checkout', '-q', '-b', 'wrong-target']);

    const service = new TypeScriptMemoryService(workspace);
    await service.execute({ command: 'init', json: true });

    const setup = await service.execute({
      command: 'session-setup',
      json: true,
      args: {
        runId: 'target-branch-run',
        feature: 'f-target',
        baseBranch: defaultBranch,
        targetBranch,
        tasks: [{
          issueId: 'issue-1',
          branch: 'feature-task',
          worktreePath: path.join(workspace, '.cnogo', 'worktrees', 'target-branch-run', 'issue-1'),
          mergeOrder: 0,
        }],
      },
    });
    expect(setup.ok).toBe(true);

    const merge = await service.execute({
      command: 'session-merge',
      json: true,
      args: { runId: 'target-branch-run' },
    });
    expect(merge.ok).toBe(true);

    expect(runGit(workspace, ['show', `${targetBranch}:README.md`]).stdout).toBe('feature change');
    expect(runGit(workspace, ['show', 'wrong-target:README.md']).stdout).toBe('# test');

    service.dispose();
  });

  it('reports session resolved tier as 2 when fallback merge strategy is used', async () => {
    const workspace = createWorkspace();
    initGitRepo(workspace);
    const baseBranch = mustGit(workspace, ['rev-parse', '--abbrev-ref', 'HEAD']).stdout;

    mustGit(workspace, ['checkout', '-q', '-b', 'feature-task']);
    fs.writeFileSync(path.join(workspace, 'README.md'), 'incoming\n', 'utf-8');
    mustGit(workspace, ['add', 'README.md']);
    mustGit(workspace, ['commit', '-m', 'incoming', '-q']);

    mustGit(workspace, ['checkout', '-q', baseBranch]);
    fs.writeFileSync(path.join(workspace, 'README.md'), 'local\n', 'utf-8');
    mustGit(workspace, ['add', 'README.md']);
    mustGit(workspace, ['commit', '-m', 'local', '-q']);

    const service = new TypeScriptMemoryService(workspace);
    await service.execute({ command: 'init', json: true });

    const setup = await service.execute({
      command: 'session-setup',
      json: true,
      args: {
        runId: 'tier-run',
        feature: 'f-tier',
        baseBranch,
        targetBranch: baseBranch,
        tasks: [{
          issueId: 'issue-2',
          branch: 'feature-task',
          worktreePath: path.join(workspace, '.cnogo', 'worktrees', 'tier-run', 'issue-2'),
          mergeOrder: 0,
        }],
      },
    });
    expect(setup.ok).toBe(true);

    const merge = await service.execute({
      command: 'session-merge',
      json: true,
      args: { runId: 'tier-run' },
    });
    expect(merge.ok).toBe(true);
    expect(merge.data).toMatchObject({ resolvedTier: 2 });

    const status = await service.execute({
      command: 'session-status',
      json: true,
      args: { runId: 'tier-run' },
    });
    expect(status.ok).toBe(true);
    expect((status.data as { session: { resolvedTier: number } }).session.resolvedTier).toBe(2);

    service.dispose();
  });
});

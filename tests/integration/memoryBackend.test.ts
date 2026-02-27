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
    await service.execute({ command: 'claim', json: true, args: { id, actor: 'worker-a' } });
    await service.execute({ command: 'report-done', json: true, args: { id, actor: 'worker-a' } });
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

  it('enforces claim CAS and leader-only close semantics', async () => {
    const workspace = createWorkspace();
    const service = new TypeScriptMemoryService(workspace);
    await service.execute({ command: 'init', json: true });

    const created = await service.execute({
      command: 'create',
      json: true,
      args: { title: 'claim-cas', type: 'task', feature: 'f-cas' },
    });
    const issueId = (created.data as { id: string }).id;

    const firstClaim = await service.execute({
      command: 'claim',
      json: true,
      args: { id: issueId, actor: 'worker-a' },
    });
    expect(firstClaim.ok).toBe(true);

    const secondClaim = await service.execute({
      command: 'claim',
      json: true,
      args: { id: issueId, actor: 'worker-b' },
    });
    expect(secondClaim.ok).toBe(false);
    expect(secondClaim.error).toContain('not claimable');

    const workerClose = await service.execute({
      command: 'close',
      json: true,
      args: { id: issueId, actor: 'worker-b', reason: 'force-close' },
    });
    expect(workerClose.ok).toBe(false);
    expect(workerClose.error).toContain('leader');

    const reportDone = await service.execute({
      command: 'report-done',
      json: true,
      args: { id: issueId, actor: 'worker-a' },
    });
    expect(reportDone.ok).toBe(true);

    const leaderClose = await service.execute({
      command: 'close',
      json: true,
      args: { id: issueId, actor: 'leader', reason: 'verified-close' },
    });
    expect(leaderClose.ok).toBe(true);
    expect(leaderClose.data).toMatchObject({ id: issueId, status: 'closed' });

    service.dispose();
  });

  it('tracks orchestration runs, sessions, and events', async () => {
    const workspace = createWorkspace();
    const service = new TypeScriptMemoryService(workspace);
    await service.execute({ command: 'init', json: true });

    const started = await service.execute({
      command: 'run-start',
      json: true,
      args: {
        runId: 'run-ledger',
        feature: 'ledger-feature',
        mode: 'team',
        command: 'spawn',
      },
    });
    expect(started.ok).toBe(true);
    expect(started.data).toMatchObject({
      id: 'run-ledger',
      feature: 'ledger-feature',
      status: 'active',
    });

    const active = await service.execute({
      command: 'run-active',
      json: true,
      args: { feature: 'ledger-feature' },
    });
    expect(active.ok).toBe(true);
    expect(active.data).toMatchObject({ id: 'run-ledger' });

    const session = await service.execute({
      command: 'agent-session-start',
      json: true,
      args: {
        runId: 'run-ledger',
        agentName: 'meridian-implementer',
        capability: 'implement',
        taskId: 'cn-task',
        state: 'queued',
      },
    });
    expect(session.ok).toBe(true);
    const sessionId = (session.data as { id: string }).id;

    const updated = await service.execute({
      command: 'agent-session-update',
      json: true,
      args: {
        sessionId,
        state: 'working',
        turnsDelta: 1,
      },
    });
    expect(updated.ok).toBe(true);
    expect(updated.data).toMatchObject({ state: 'working', turns: 1 });

    const event = await service.execute({
      command: 'orchestrator-event',
      json: true,
      args: {
        runId: 'run-ledger',
        sessionId,
        agentName: 'meridian-implementer',
        eventType: 'spawn_requested',
        data: { task: 'Investigate bug' },
      },
    });
    expect(event.ok).toBe(true);
    expect(event.data).toMatchObject({ runId: 'run-ledger', eventType: 'spawn_requested' });

    const completedSession = await service.execute({
      command: 'agent-session-complete',
      json: true,
      args: {
        sessionId,
        state: 'done',
      },
    });
    expect(completedSession.ok).toBe(true);
    expect(completedSession.data).toMatchObject({ state: 'done' });

    const completedRun = await service.execute({
      command: 'run-complete',
      json: true,
      args: {
        runId: 'run-ledger',
        status: 'completed',
      },
    });
    expect(completedRun.ok).toBe(true);
    expect(completedRun.data).toMatchObject({ id: 'run-ledger', status: 'completed' });

    const fetched = await service.execute({
      command: 'run-get',
      json: true,
      args: {
        runId: 'run-ledger',
      },
    });
    expect(fetched.ok).toBe(true);
    expect(fetched.data).toMatchObject({ id: 'run-ledger', status: 'completed' });

    const listed = await service.execute({
      command: 'run-list',
      json: true,
      args: {
        feature: 'ledger-feature',
        mode: 'team',
        status: 'completed',
        limit: 5,
      },
    });
    expect(listed.ok).toBe(true);
    expect(listed.data).toMatchObject([{ id: 'run-ledger', mode: 'team', status: 'completed' }]);

    const snapshot = await service.execute({
      command: 'run-snapshot',
      json: true,
      args: {
        runId: 'run-ledger',
      },
    });
    expect(snapshot.ok).toBe(true);
    expect(snapshot.data).toMatchObject({
      run: { id: 'run-ledger', status: 'completed' },
      sessions: [{ id: sessionId }],
      events: [{ eventType: 'spawn_requested' }],
    });

    service.dispose();
  });

  it('supports agent message send/list/read lifecycle', async () => {
    const workspace = createWorkspace();
    const service = new TypeScriptMemoryService(workspace);
    await service.execute({ command: 'init', json: true });

    await service.execute({
      command: 'run-start',
      json: true,
      args: {
        runId: 'run-msg',
        feature: 'f-msg',
        mode: 'team',
        command: 'team implement',
      },
    });

    const sent = await service.execute({
      command: 'agent-message-send',
      json: true,
      args: {
        runId: 'run-msg',
        fromAgent: 'meridian-orchestrator',
        toAgent: 'worker:cn-1',
        subject: 'task-assignment',
        body: 'Implement cn-1',
      },
    });
    expect(sent.ok).toBe(true);
    const messageId = (sent.data as { id: string }).id;

    const listed = await service.execute({
      command: 'agent-message-list',
      json: true,
      args: {
        runId: 'run-msg',
        toAgent: 'worker:cn-1',
      },
    });
    expect(listed.ok).toBe(true);
    expect(listed.data).toMatchObject([{ id: messageId, status: 'queued' }]);

    const read = await service.execute({
      command: 'agent-message-read',
      json: true,
      args: { id: messageId },
    });
    expect(read.ok).toBe(true);
    expect(read.data).toMatchObject({ id: messageId, status: 'read' });

    service.dispose();
  });

  it('filters active runs by mode when requested', async () => {
    const workspace = createWorkspace();
    const service = new TypeScriptMemoryService(workspace);
    await service.execute({ command: 'init', json: true });

    await service.execute({
      command: 'run-start',
      json: true,
      args: {
        runId: 'run-team',
        feature: 'same-feature',
        mode: 'team',
        command: 'spawn',
      },
    });

    await service.execute({
      command: 'run-start',
      json: true,
      args: {
        runId: 'run-solo',
        feature: 'same-feature',
        mode: 'solo',
        command: 'plan',
      },
    });

    const teamActive = await service.execute({
      command: 'run-active',
      json: true,
      args: { feature: 'same-feature', mode: 'team' },
    });
    expect(teamActive.ok).toBe(true);
    expect(teamActive.data).toMatchObject({ id: 'run-team', mode: 'team' });

    const soloActive = await service.execute({
      command: 'run-active',
      json: true,
      args: { feature: 'same-feature', mode: 'solo' },
    });
    expect(soloActive.ok).toBe(true);
    expect(soloActive.data).toMatchObject({ id: 'run-solo', mode: 'solo' });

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

  it('persists transition checkpoints and provides resume bootstrap payload', async () => {
    const workspace = createWorkspace();
    const service = new TypeScriptMemoryService(workspace);
    await service.execute({ command: 'init', json: true });

    const created = await service.execute({
      command: 'create',
      json: true,
      args: {
        title: 'resume task',
        type: 'task',
        feature: 'resume-feature',
      },
    });
    const id = (created.data as { id: string }).id;

    await service.execute({ command: 'claim', json: true, args: { id, actor: 'worker-a' } });
    await service.execute({ command: 'report-done', json: true, args: { id, actor: 'worker-a' } });
    await service.execute({ command: 'close', json: true, args: { id, actor: 'leader', reason: 'completed' } });

    const latest = await service.execute({
      command: 'checkpoint-latest',
      json: true,
      args: { feature: 'resume-feature' },
    });
    expect(latest.ok).toBe(true);
    expect(latest.data).toMatchObject({
      feature: 'resume-feature',
      step: 'close',
      command: 'close',
    });

    const bootstrap = await service.execute({
      command: 'resume-bootstrap',
      json: true,
      args: { feature: 'resume-feature', limit: 5 },
    });
    expect(bootstrap.ok).toBe(true);
    expect(bootstrap.data).toMatchObject({
      feature: 'resume-feature',
    });

    const payload = bootstrap.data as {
      checkpoint: unknown;
      recentCheckpoints: unknown[];
      nextCommand: string;
      stats: { total: number };
    };
    expect(payload.checkpoint).toBeTruthy();
    expect(Array.isArray(payload.recentCheckpoints)).toBe(true);
    expect(payload.recentCheckpoints.length).toBeGreaterThan(0);
    expect(payload.stats.total).toBe(1);
    expect(typeof payload.nextCommand).toBe('string');
    expect(payload.nextCommand.length).toBeGreaterThan(0);

    service.dispose();
  });

  it('reconciles missing session state from checkpoint fallback', async () => {
    const workspace = createWorkspace();
    const service = new TypeScriptMemoryService(workspace);
    await service.execute({ command: 'init', json: true });

    const created = await service.execute({
      command: 'create',
      json: true,
      args: {
        title: 'checkpoint fallback task',
        type: 'task',
        feature: 'fallback-feature',
      },
    });
    const issueId = (created.data as { id: string }).id;

    const stored = await service.execute({
      command: 'checkpoint-store',
      json: true,
      args: {
        runId: 'missing-run',
        feature: 'fallback-feature',
        command: 'session-cleanup',
        step: 'session-cleanup',
        type: 'manual',
        payload: {
          tasks: [{ issueId, status: 'merged' }],
        },
      },
    });
    expect(stored.ok).toBe(true);

    const reconciled = await service.execute({
      command: 'session-reconcile',
      json: true,
      args: {
        runId: 'missing-run',
      },
    });
    expect(reconciled.ok).toBe(true);
    expect(reconciled.data).toMatchObject({
      checkpointFallback: {
        recoveredRuns: 1,
        closedIssues: 1,
      },
    });

    const issue = await service.execute({
      command: 'show',
      json: true,
      args: { id: issueId },
    });
    expect(issue.ok).toBe(true);
    expect(issue.data).toMatchObject({ id: issueId, status: 'closed' });

    service.dispose();
  });

  it('does not close pending tasks from partial session-merge checkpoint fallback', async () => {
    const workspace = createWorkspace();
    const service = new TypeScriptMemoryService(workspace);
    await service.execute({ command: 'init', json: true });

    const first = await service.execute({
      command: 'create',
      json: true,
      args: {
        title: 'fallback merged task',
        type: 'task',
        feature: 'fallback-partial',
      },
    });
    const second = await service.execute({
      command: 'create',
      json: true,
      args: {
        title: 'fallback pending task',
        type: 'task',
        feature: 'fallback-partial',
      },
    });
    const firstId = (first.data as { id: string }).id;
    const secondId = (second.data as { id: string }).id;

    const stored = await service.execute({
      command: 'checkpoint-store',
      json: true,
      args: {
        runId: 'partial-run',
        feature: 'fallback-partial',
        command: 'session-merge',
        step: 'session-merge',
        type: 'manual',
        payload: {
          ok: true,
          status: 'conflict',
          merged: 1,
          mergedIndex: 0,
          tasks: [
            { issueId: firstId, status: 'merged' },
            { issueId: secondId, status: 'pending' },
          ],
        },
      },
    });
    expect(stored.ok).toBe(true);

    const reconciled = await service.execute({
      command: 'session-reconcile',
      json: true,
      args: {
        runId: 'partial-run',
      },
    });
    expect(reconciled.ok).toBe(true);
    expect(reconciled.data).toMatchObject({
      checkpointFallback: {
        recoveredRuns: 1,
        closedIssues: 1,
      },
    });

    const mergedIssue = await service.execute({
      command: 'show',
      json: true,
      args: { id: firstId },
    });
    const pendingIssue = await service.execute({
      command: 'show',
      json: true,
      args: { id: secondId },
    });
    expect(mergedIssue.ok).toBe(true);
    expect(mergedIssue.data).toMatchObject({ id: firstId, status: 'closed' });
    expect(pendingIssue.ok).toBe(true);
    expect(pendingIssue.data).toMatchObject({ id: secondId, status: 'open' });

    service.dispose();
  });

  it('roundtrips child counters through export/import so parent child ids keep incrementing', async () => {
    const sourceWorkspace = createWorkspace();
    const sourceService = new TypeScriptMemoryService(sourceWorkspace);
    await sourceService.execute({ command: 'init', json: true });

    const parent = await sourceService.execute({
      command: 'create',
      json: true,
      args: {
        title: 'parent plan',
        type: 'plan',
        feature: 'counter-feature',
      },
    });
    const parentId = (parent.data as { id: string }).id;

    const firstChild = await sourceService.execute({
      command: 'create',
      json: true,
      args: {
        title: 'first child',
        type: 'task',
        feature: 'counter-feature',
        parentId,
      },
    });
    expect(firstChild.ok).toBe(true);
    expect((firstChild.data as { id: string }).id).toBe(`${parentId}.1`);

    const exported = await sourceService.execute({ command: 'export', json: true });
    expect(exported.ok).toBe(true);
    sourceService.dispose();

    const targetWorkspace = createWorkspace();
    fs.mkdirSync(path.join(targetWorkspace, '.cnogo'), { recursive: true });
    fs.copyFileSync(
      path.join(sourceWorkspace, '.cnogo', 'issues.jsonl'),
      path.join(targetWorkspace, '.cnogo', 'issues.jsonl'),
    );

    const targetService = new TypeScriptMemoryService(targetWorkspace);
    await targetService.execute({ command: 'init', json: true });
    const imported = await targetService.execute({ command: 'import', json: true });
    expect(imported.ok).toBe(true);

    const secondChild = await targetService.execute({
      command: 'create',
      json: true,
      args: {
        title: 'second child',
        type: 'task',
        feature: 'counter-feature',
        parentId,
      },
    });
    expect(secondChild.ok).toBe(true);
    expect((secondChild.data as { id: string }).id).toBe(`${parentId}.2`);

    targetService.dispose();
  });

  it('roundtrips orchestration ledger tables through export/import', async () => {
    const sourceWorkspace = createWorkspace();
    const sourceService = new TypeScriptMemoryService(sourceWorkspace);
    await sourceService.execute({ command: 'init', json: true });

    const runStarted = await sourceService.execute({
      command: 'run-start',
      json: true,
      args: {
        runId: 'run-ledger-export',
        feature: 'ledger-feature',
        mode: 'team',
        command: 'team implement',
      },
    });
    expect(runStarted.ok).toBe(true);

    const sessionStarted = await sourceService.execute({
      command: 'agent-session-start',
      json: true,
      args: {
        runId: 'run-ledger-export',
        agentName: 'meridian-orchestrator',
        capability: 'team',
        taskId: 'ledger-feature:01',
        state: 'working',
      },
    });
    expect(sessionStarted.ok).toBe(true);
    const sessionId = (sessionStarted.data as { id: string }).id;

    const eventLogged = await sourceService.execute({
      command: 'orchestrator-event',
      json: true,
      args: {
        runId: 'run-ledger-export',
        sessionId,
        agentName: 'meridian-orchestrator',
        eventType: 'team_implement_started',
        data: { feature: 'ledger-feature' },
      },
    });
    expect(eventLogged.ok).toBe(true);

    const messageSent = await sourceService.execute({
      command: 'agent-message-send',
      json: true,
      args: {
        runId: 'run-ledger-export',
        fromAgent: 'meridian-orchestrator',
        toAgent: 'worker:ledger-1',
        subject: 'task-assignment',
        body: 'Implement ledger task',
      },
    });
    expect(messageSent.ok).toBe(true);

    const checkpointStored = await sourceService.execute({
      command: 'checkpoint-store',
      json: true,
      args: {
        runId: 'run-ledger-export',
        feature: 'ledger-feature',
        command: 'team implement',
        step: 'team-setup',
        payload: { tasks: 1 },
      },
    });
    expect(checkpointStored.ok).toBe(true);

    const exported = await sourceService.execute({ command: 'export', json: true });
    expect(exported.ok).toBe(true);
    sourceService.dispose();

    const targetWorkspace = createWorkspace();
    fs.mkdirSync(path.join(targetWorkspace, '.cnogo'), { recursive: true });
    fs.copyFileSync(
      path.join(sourceWorkspace, '.cnogo', 'issues.jsonl'),
      path.join(targetWorkspace, '.cnogo', 'issues.jsonl'),
    );

    const targetService = new TypeScriptMemoryService(targetWorkspace);
    await targetService.execute({ command: 'init', json: true });
    const imported = await targetService.execute({ command: 'import', json: true });
    expect(imported.ok).toBe(true);

    const run = await targetService.execute({
      command: 'run-get',
      json: true,
      args: { runId: 'run-ledger-export' },
    });
    expect(run.ok).toBe(true);
    expect(run.data).toMatchObject({ id: 'run-ledger-export', feature: 'ledger-feature' });

    const snapshot = await targetService.execute({
      command: 'run-snapshot',
      json: true,
      args: { runId: 'run-ledger-export' },
    });
    expect(snapshot.ok).toBe(true);
    expect(snapshot.data).toMatchObject({
      run: { id: 'run-ledger-export' },
      sessions: [{ id: sessionId }],
      events: [{ eventType: 'team_implement_started' }],
    });

    const messages = await targetService.execute({
      command: 'agent-message-list',
      json: true,
      args: { runId: 'run-ledger-export' },
    });
    expect(messages.ok).toBe(true);
    expect(messages.data).toMatchObject([{ subject: 'task-assignment' }]);

    const checkpoint = await targetService.execute({
      command: 'checkpoint-latest',
      json: true,
      args: { runId: 'run-ledger-export' },
    });
    expect(checkpoint.ok).toBe(true);
    expect(checkpoint.data).toMatchObject({
      runId: 'run-ledger-export',
      step: 'team-setup',
    });

    targetService.dispose();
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
    expect((setup.data as { session: { baseCommit: string } }).session.baseCommit).toMatch(/^[0-9a-f]{7,40}$/);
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

  it('reconciles orphaned open task when branch ancestry proves merged', async () => {
    const workspace = createWorkspace();
    initGitRepo(workspace);
    const service = new TypeScriptMemoryService(workspace);
    await service.execute({ command: 'init', json: true });

    const created = await service.execute({
      command: 'create',
      json: true,
      args: { title: 'ancestry task', type: 'task', feature: 'ancestry-feature' },
    });
    const issueId = (created.data as { id: string }).id;

    const baseBranch = mustGit(workspace, ['rev-parse', '--abbrev-ref', 'HEAD']).stdout;
    const branchName = `team/ancestry/${issueId}`;
    mustGit(workspace, ['checkout', '-q', '-b', branchName]);
    fs.writeFileSync(path.join(workspace, 'README.md'), 'ancestry branch content\n', 'utf-8');
    mustGit(workspace, ['add', 'README.md']);
    mustGit(workspace, ['commit', '-m', 'ancestry branch', '-q']);
    mustGit(workspace, ['checkout', '-q', baseBranch]);
    mustGit(workspace, ['merge', '--no-ff', '--no-edit', branchName]);

    const setup = await service.execute({
      command: 'session-setup',
      json: true,
      args: {
        runId: 'ancestry-run',
        feature: 'ancestry-feature',
        baseBranch,
        targetBranch: baseBranch,
        tasks: [{
          issueId,
          branch: branchName,
          worktreePath: path.join(workspace, '.cnogo', 'worktrees', 'ancestry-run', issueId),
          mergeOrder: 0,
        }],
      },
    });
    expect(setup.ok).toBe(true);

    const reconcile = await service.execute({
      command: 'session-reconcile',
      json: true,
      args: {
        runId: 'ancestry-run',
      },
    });
    expect(reconcile.ok).toBe(true);
    expect(reconcile.data).toMatchObject({
      closedIssues: [{ issueId }],
    });

    const issue = await service.execute({
      command: 'show',
      json: true,
      args: { id: issueId },
    });
    expect(issue.ok).toBe(true);
    expect(issue.data).toMatchObject({ id: issueId, status: 'closed' });

    service.dispose();
  });
});

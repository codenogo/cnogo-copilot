import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({}));

import { handleImplement } from '../../extension/src/participant/handlers/implementHandler.js';

function createStreamerMock() {
  return {
    heading: vi.fn(),
    markdown: vi.fn(),
    error: vi.fn(),
    progress: vi.fn(),
    phase: vi.fn(),
    code: vi.fn(),
    table: vi.fn(),
    button: vi.fn(),
    artifact: vi.fn(),
  };
}

function createPlan() {
  return {
    schemaVersion: 2,
    feature: 'feat-a',
    planNumber: 1,
    generatedAt: '2026-01-01T00:00:00.000Z',
    memoryEpicId: 'ISSUE-0001',
    memoryPlanId: 'ISSUE-0001.1',
    tasks: [
      {
        name: 'Task one',
        action: 'Implement one',
        files: ['src/a.ts'],
        verify: ['npm test --silent'],
        blockedBy: [],
        tdd: {
          required: true,
          failingVerify: ['npm test --silent'],
          passingVerify: ['npm test --silent'],
          reason: 'coverage',
        },
        memoryId: 'ISSUE-0002',
      },
      {
        name: 'Task two',
        action: 'Implement two',
        files: ['src/b.ts'],
        verify: ['npm run lint'],
        blockedBy: [1],
        tdd: {
          required: true,
          failingVerify: ['npm run lint'],
          passingVerify: ['npm run lint'],
          reason: 'lint',
        },
        memoryId: 'ISSUE-0003',
      },
    ],
  };
}

function createDeps(showState: string = 'done_by_worker') {
  let sessionCounter = 0;
  const memoryExecute = vi.fn(async (input: { command: string; args: Record<string, unknown> }) => {
    if (input.command === 'phase-set') {
      return {
        ok: true,
        exitCode: 0,
        stdout: '',
        stderr: '',
        data: {
          feature: input.args.feature,
          phase: input.args.phase,
        },
      };
    }
    if (input.command === 'show') {
      return {
        ok: true,
        exitCode: 0,
        stdout: '',
        stderr: '',
        data: {
          id: input.args.id,
          state: showState,
          status: 'in_progress',
        },
      };
    }
    return {
      ok: true,
      exitCode: 0,
      stdout: '',
      stderr: '',
      data: {},
    };
  });

  const deps = {
    stateMachine: {
      getFeature: vi.fn(() => 'feat-a'),
      transition: vi.fn(async () => ({ ok: true })),
    },
    artifactManager: {
      read: vi.fn(async () => createPlan()),
      write: vi.fn(async () => ({ ok: true })),
    },
    hookManager: {},
    budgetManager: {},
    handoffManager: {},
    dashboard: {},
    memoryService: {
      execute: memoryExecute,
    },
    sessionTracker: {
      startSession: vi.fn(() => 'tracker-1'),
      completeSession: vi.fn(),
      markStalled: vi.fn(),
    },
    orchestratorService: {
      ensureRun: vi.fn(async () => ({ id: 'impl-test-run' })),
      startAgentSession: vi.fn(async () => ({ id: `as-${++sessionCounter}` })),
      completeAgentSession: vi.fn(async () => ({ id: 'as-complete' })),
      completeRun: vi.fn(async () => ({ id: 'impl-test-run', status: 'completed' })),
      logEvent: vi.fn(async () => {}),
    },
    agentRunner: {
      run: vi.fn(async () => ({
        ok: true,
        text: 'TASK_DONE: [ISSUE-0002]',
        turns: 2,
        toolCalls: 2,
        invokedTools: ['memory_claim', 'memory_report_done'],
        missingTools: [],
        profilePath: '.github/agents/meridian-implementer.agent.md',
        model: {
          id: 'model-id',
          name: 'Model',
          vendor: 'copilot',
          family: 'sonnet',
          version: '1',
        },
      })),
    },
  };

  return deps;
}

describe('implementHandler', () => {
  it('runs implementer agent for each task and writes completed summary', async () => {
    const deps = createDeps('done_by_worker');
    const streamer = createStreamerMock();

    await handleImplement(deps as any, 'feat-a 1', streamer as any, {} as any, {} as any);

    expect(deps.agentRunner.run).toHaveBeenCalledTimes(2);
    expect(deps.agentRunner.run).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        agentName: 'meridian-implementer',
        strictToolAvailability: true,
      }),
      expect.anything(),
    );
    expect(deps.memoryService.execute).toHaveBeenCalledWith(expect.objectContaining({
      command: 'show',
      args: { id: 'ISSUE-0002' },
    }));
    expect(deps.memoryService.execute).toHaveBeenCalledWith(expect.objectContaining({
      command: 'show',
      args: { id: 'ISSUE-0003' },
    }));
    expect(deps.artifactManager.write).toHaveBeenCalledWith(
      'feat-a',
      'SUMMARY',
      expect.objectContaining({
        status: 'completed',
        tasks: expect.arrayContaining([
          expect.objectContaining({ taskId: 'ISSUE-0002', state: 'done' }),
          expect.objectContaining({ taskId: 'ISSUE-0003', state: 'done' }),
        ]),
      }),
      1,
    );
    expect(deps.orchestratorService.completeRun).toHaveBeenCalledWith(expect.objectContaining({
      runId: 'impl-test-run',
      status: 'completed',
    }));
    expect(streamer.progress).toHaveBeenCalledWith('Implementation lifecycle completed');
  });

  it('fails when agent run does not advance task to done state and writes failed summary', async () => {
    const deps = createDeps('in_progress');
    const streamer = createStreamerMock();

    await expect(
      handleImplement(deps as any, 'feat-a 1', streamer as any, {} as any, {} as any),
    ).rejects.toThrow(/did not reach done state/);

    expect(deps.artifactManager.write).toHaveBeenCalledWith(
      'feat-a',
      'SUMMARY',
      expect.objectContaining({
        status: 'failed',
        tasks: expect.arrayContaining([
          expect.objectContaining({ taskId: 'ISSUE-0002', state: 'failed' }),
          expect.objectContaining({ taskId: 'ISSUE-0003', state: 'skipped' }),
        ]),
      }),
      1,
    );
    expect(deps.sessionTracker.markStalled).toHaveBeenCalled();
    expect(deps.orchestratorService.completeRun).toHaveBeenCalledWith(expect.objectContaining({
      runId: 'impl-test-run',
      status: 'failed',
    }));
  });
});

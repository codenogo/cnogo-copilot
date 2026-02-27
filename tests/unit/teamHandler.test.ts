import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  workspace: {
    getConfiguration: () => ({
      get: (_key: string, fallback: number) => fallback,
    }),
    workspaceFolders: [{ uri: { fsPath: '/tmp/cnogo-team-test' } }],
  },
}));

import { handleTeam } from '../../extension/src/participant/handlers/teamHandler.js';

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

function createDeps(overrides: Record<string, unknown> = {}): any {
  const run = {
    id: 'run-1',
    feature: 'feat-a',
    mode: 'team',
    command: 'team implement',
    status: 'active',
    startedAt: '2026-01-01T00:00:00.000Z',
    completedAt: '',
    metadata: {},
  };
  const snapshot = {
    run,
    sessions: [
      {
        id: 'as-1',
        runId: run.id,
        agentName: 'meridian-orchestrator',
        capability: 'team',
        taskId: 'feat-a:01',
        parentAgent: '',
        state: 'working',
        turns: 2,
        startedAt: '2026-01-01T00:00:01.000Z',
        lastActivityAt: '2026-01-01T00:00:05.000Z',
        completedAt: '',
        metadata: {},
      },
    ],
    events: [
      {
        id: 1,
        runId: run.id,
        sessionId: 'as-1',
        agentName: 'meridian-orchestrator',
        eventType: 'team_implement_started',
        level: 'info',
        data: {},
        createdAt: '2026-01-01T00:00:06.000Z',
      },
    ],
  };

  const deps = {
    stateMachine: {
      getFeature: vi.fn(() => 'feat-a'),
      transition: vi.fn(async () => ({ ok: true })),
    },
    artifactManager: {
      read: vi.fn(async () => null),
    },
    hookManager: {},
    budgetManager: {},
    handoffManager: {},
    sessionTracker: {
      startSession: vi.fn(() => 'tracker-1'),
      completeSession: vi.fn(),
      markStalled: vi.fn(),
    },
    dashboard: {},
    memoryService: {
      execute: vi.fn(async () => ({
        ok: true,
        exitCode: 0,
        stdout: '',
        stderr: '',
        data: { session: { id: 'ws-1', runId: run.id } },
      })),
    },
      orchestratorService: {
        getRun: vi.fn(async (runId: string) => ({ ...run, id: runId })),
        getActiveRun: vi.fn(async () => run),
        listRuns: vi.fn(async () => []),
        getRunSnapshot: vi.fn(async () => snapshot),
      ensureRun: vi.fn(async () => ({ id: 'team-run-1' })),
      startAgentSession: vi.fn(async ({ taskId }: { taskId?: string }) => ({
        id: taskId ? `session-${taskId}` : 'session-orchestrator',
      })),
        logEvent: vi.fn(async () => {}),
        sendAgentMessage: vi.fn(async () => ({
          id: 'msg-1',
          runId: run.id,
          fromAgent: 'meridian-orchestrator',
          toAgent: 'worker:ISSUE-0002',
          subject: 'task-assignment',
          body: '',
          status: 'queued',
          createdAt: '2026-01-01T00:00:00.000Z',
          readAt: '',
          metadata: {},
        })),
        listAgentMessages: vi.fn(async () => []),
        markAgentMessageRead: vi.fn(async () => ({
          id: 'msg-1',
          runId: run.id,
          fromAgent: 'meridian-orchestrator',
          toAgent: 'worker:ISSUE-0002',
          subject: 'task-assignment',
          body: '',
          status: 'read',
          createdAt: '2026-01-01T00:00:00.000Z',
          readAt: '2026-01-01T00:00:00.000Z',
          metadata: {},
        })),
        completeAgentSession: vi.fn(async () => {}),
        completeRun: vi.fn(async () => {}),
      },
    agentRunner: {
      run: vi.fn(async () => ({
        ok: true,
        text: 'ok',
        turns: 1,
        toolCalls: 1,
        invokedTools: ['memory_claim', 'memory_report_done'],
        missingTools: [],
        profilePath: '.github/agents/meridian-implementer.agent.md',
        model: {
          id: 'test-model',
          name: 'Test Model',
          vendor: 'copilot',
          family: 'sonnet',
          version: '1',
        },
      })),
    },
  };

  return {
    ...deps,
    ...overrides,
  };
}

describe('teamHandler /team status', () => {
  it('renders status from active team run snapshot', async () => {
    const deps = createDeps();
    const streamer = createStreamerMock();

    await handleTeam(deps as any, 'status feat-a', streamer as any, {} as any, {} as any);

    expect(deps.orchestratorService.getActiveRun).toHaveBeenCalledWith('feat-a', 'team');
    expect(deps.orchestratorService.getRunSnapshot).toHaveBeenCalledWith('run-1');
    expect(deps.memoryService.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        command: 'session-status',
        args: { runId: 'run-1' },
      }),
    );
    expect(streamer.heading).toHaveBeenCalledWith('Team Status: feat-a');
    expect(streamer.table).toHaveBeenCalledTimes(2);
    expect(streamer.progress).toHaveBeenCalledWith('Team status loaded');
    expect(streamer.error).not.toHaveBeenCalled();
  });

  it('falls back to latest run list when no active team run exists', async () => {
    const run = {
      id: 'run-2',
      feature: 'feat-a',
      mode: 'team',
      command: 'team implement',
      status: 'completed',
      startedAt: '2026-01-01T00:00:00.000Z',
      completedAt: '2026-01-01T00:00:20.000Z',
      metadata: {},
    };
    const deps = createDeps({
      orchestratorService: {
        getRun: vi.fn(async () => run),
        getActiveRun: vi.fn(async () => null),
        listRuns: vi.fn(async () => [run]),
        getRunSnapshot: vi.fn(async () => ({
          run,
          sessions: [],
          events: [],
        })),
        listAgentMessages: vi.fn(async () => []),
      },
      memoryService: {
        execute: vi.fn(async () => ({
          ok: false,
          exitCode: 1,
          stdout: '',
          stderr: 'session missing',
          error: 'session missing',
        })),
      },
    });
    const streamer = createStreamerMock();

    await handleTeam(deps as any, 'status feat-a', streamer as any, {} as any, {} as any);

    expect(deps.orchestratorService.listRuns).toHaveBeenCalledWith({
      feature: 'feat-a',
      mode: 'team',
      limit: 1,
    });
    expect(deps.orchestratorService.getRunSnapshot).toHaveBeenCalledWith('run-2');
    expect(streamer.heading).toHaveBeenCalledWith('Team Status: feat-a');
    expect(streamer.error).not.toHaveBeenCalled();
  });

  it('rejects invalid feature slug for status', async () => {
    const deps = createDeps();
    const streamer = createStreamerMock();

    await handleTeam(deps as any, 'status bad/slug', streamer as any, {} as any, {} as any);

    expect(streamer.error).toHaveBeenCalledWith('Invalid feature slug. Use only letters, numbers, ".", "_" or "-".');
    expect(deps.orchestratorService.getActiveRun).not.toHaveBeenCalled();
  });

  it('treats single run-prefixed token as feature slug unless --run is provided', async () => {
    const deps = createDeps();
    const streamer = createStreamerMock();

    await handleTeam(deps as any, 'status run-feature', streamer as any, {} as any, {} as any);

    expect(deps.orchestratorService.getActiveRun).toHaveBeenCalledWith('run-feature', 'team');
    expect(deps.orchestratorService.getRun).not.toHaveBeenCalled();
  });
});

describe('teamHandler /team implement', () => {
  it('executes dependent tasks only after memory dependencies complete', async () => {
    const callOrder: string[] = [];
    let firstTaskFinished = false;

    const plan = {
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
          blockedBy: [],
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

    const deps = createDeps({
      artifactManager: {
        read: vi.fn(async () => plan),
      },
      memoryService: {
        execute: vi.fn(async (input: { command: string; args?: Record<string, unknown> }) => {
          if (input.command === 'show') {
            if (input.args?.id === 'ISSUE-0002') {
              return {
                ok: true,
                exitCode: 0,
                stdout: '',
                stderr: '',
                data: { id: 'ISSUE-0002', deps: [] },
              };
            }
            if (input.args?.id === 'ISSUE-0003') {
              return {
                ok: true,
                exitCode: 0,
                stdout: '',
                stderr: '',
                data: {
                  id: 'ISSUE-0003',
                  deps: [{ depType: 'blocks', dependsOnId: 'ISSUE-0002' }],
                },
              };
            }
          }

          if (input.command === 'session-setup') {
            return { ok: true, exitCode: 0, stdout: '', stderr: '', data: { ok: true } };
          }
          if (input.command === 'session-merge') {
            return { ok: true, exitCode: 0, stdout: '', stderr: '', data: { merged: true } };
          }
          if (input.command === 'session-status') {
            return { ok: true, exitCode: 0, stdout: '', stderr: '', data: { status: 'merged' } };
          }

          return { ok: true, exitCode: 0, stdout: '', stderr: '', data: {} };
        }),
      },
      agentRunner: {
        run: vi.fn(async (input: { context?: { taskId?: string } }) => {
          const taskId = input.context?.taskId;
          callOrder.push(`start:${taskId}`);

          if (taskId === 'ISSUE-0002') {
            await new Promise((resolve) => setTimeout(resolve, 20));
            firstTaskFinished = true;
          } else if (taskId === 'ISSUE-0003') {
            if (!firstTaskFinished) {
              throw new Error('Dependent task started before dependency completion');
            }
          }

          callOrder.push(`end:${taskId}`);
          return {
            ok: true,
            text: 'ok',
            turns: 1,
            toolCalls: 1,
            invokedTools: ['memory_claim', 'memory_report_done'],
            missingTools: [],
            profilePath: '.github/agents/meridian-implementer.agent.md',
            model: {
              id: 'test-model',
              name: 'Test Model',
              vendor: 'copilot',
              family: 'sonnet',
              version: '1',
            },
          };
        }),
      },
    });
    const streamer = createStreamerMock();

    await handleTeam(deps as any, 'implement feat-a 1', streamer as any, {} as any, {} as any);

    expect(callOrder).toEqual([
      'start:ISSUE-0002',
      'end:ISSUE-0002',
      'start:ISSUE-0003',
      'end:ISSUE-0003',
    ]);
    expect(streamer.progress).toHaveBeenCalledWith('Team session orchestration executed');
    expect(deps.orchestratorService.completeRun).toHaveBeenCalledWith(expect.objectContaining({
      runId: 'team-run-1',
      status: 'completed',
    }));
  });

  it('skips orchestration when all plan tasks are already closed', async () => {
    const plan = {
      schemaVersion: 2,
      feature: 'feat-a',
      planNumber: 1,
      generatedAt: '2026-01-01T00:00:00.000Z',
      memoryEpicId: 'ISSUE-0001',
      memoryPlanId: 'ISSUE-0001.1',
      tasks: [
        {
          name: 'Closed task',
          action: 'Already done',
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
      ],
    };

    const deps = createDeps({
      artifactManager: {
        read: vi.fn(async () => plan),
      },
      memoryService: {
        execute: vi.fn(async (input: { command: string }) => {
          if (input.command === 'show') {
            return {
              ok: true,
              exitCode: 0,
              stdout: '',
              stderr: '',
              data: {
                id: 'ISSUE-0002',
                status: 'closed',
                state: 'closed',
                deps: [],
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
        }),
      },
    });
    const streamer = createStreamerMock();

    await handleTeam(deps as any, 'implement feat-a 1', streamer as any, {} as any, {} as any);

    expect(deps.agentRunner.run).not.toHaveBeenCalled();
    expect(streamer.markdown).toHaveBeenCalledWith(expect.stringContaining('All tasks in this plan are already closed.'));
    expect(deps.orchestratorService.logEvent).toHaveBeenCalledWith(expect.objectContaining({
      eventType: 'team_implement_noop_all_closed',
    }));
    expect(deps.orchestratorService.completeRun).toHaveBeenCalledWith(expect.objectContaining({
      runId: 'team-run-1',
      status: 'completed',
    }));
  });
});

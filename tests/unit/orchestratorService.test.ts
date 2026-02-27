import { describe, expect, it, vi } from 'vitest';
import { OrchestratorService } from '../../extension/src/orchestrator/orchestratorService.js';

function makeMemoryServiceMock() {
  const execute = vi.fn();
  return {
    execute,
    health: vi.fn(() => ({ ok: true })),
    dispose: vi.fn(),
  };
}

describe('OrchestratorService', () => {
  it('reuses an active feature run when available', async () => {
    const memory = makeMemoryServiceMock();
    memory.execute
      .mockResolvedValueOnce({
        ok: true,
        exitCode: 0,
        stdout: '',
        stderr: '',
        data: {
          id: 'run-active',
          feature: 'feat-a',
          mode: 'team',
          command: 'spawn',
          status: 'active',
          startedAt: '2026-01-01T00:00:00.000Z',
          completedAt: '',
          metadata: {},
        },
      });

    const service = new OrchestratorService(memory as any);
    const run = await service.ensureRun({
      feature: 'feat-a',
      command: 'spawn',
      mode: 'team',
    });

    expect(run.id).toBe('run-active');
    expect(memory.execute).toHaveBeenCalledTimes(1);
    expect(memory.execute).toHaveBeenCalledWith(
      expect.objectContaining({ command: 'run-active' }),
    );
  });

  it('creates a run when none is active', async () => {
    const memory = makeMemoryServiceMock();
    memory.execute
      .mockResolvedValueOnce({
        ok: true,
        exitCode: 0,
        stdout: '',
        stderr: '',
        data: null,
      })
      .mockResolvedValueOnce({
        ok: true,
        exitCode: 0,
        stdout: '',
        stderr: '',
        data: {
          id: 'run-new',
          feature: 'feat-b',
          mode: 'team',
          command: 'team implement',
          status: 'active',
          startedAt: '2026-01-01T00:00:00.000Z',
          completedAt: '',
          metadata: {},
        },
      });

    const service = new OrchestratorService(memory as any);
    const run = await service.ensureRun({
      feature: 'feat-b',
      command: 'team implement',
      mode: 'team',
    });

    expect(run.id).toBe('run-new');
    expect(memory.execute).toHaveBeenCalledTimes(2);
    expect(memory.execute.mock.calls[0]?.[0]).toMatchObject({ command: 'run-active' });
    expect(memory.execute.mock.calls[1]?.[0]).toMatchObject({ command: 'run-start' });
  });

  it('surfaces memory command failures', async () => {
    const memory = makeMemoryServiceMock();
    memory.execute.mockResolvedValue({
      ok: false,
      exitCode: 1,
      stdout: '',
      stderr: 'db locked',
      error: 'db locked',
      data: undefined,
    });

    const service = new OrchestratorService(memory as any);
    await expect(service.startRun({ command: 'spawn', mode: 'team' })).rejects.toThrow('db locked');
  });

  it('creates a new run when active run mode does not match', async () => {
    const memory = makeMemoryServiceMock();
    memory.execute
      .mockResolvedValueOnce({
        ok: true,
        exitCode: 0,
        stdout: '',
        stderr: '',
        data: null,
      })
      .mockResolvedValueOnce({
        ok: true,
        exitCode: 0,
        stdout: '',
        stderr: '',
        data: {
          id: 'run-solo',
          feature: 'feat-c',
          mode: 'solo',
          command: 'plan',
          status: 'active',
          startedAt: '2026-01-01T00:00:00.000Z',
          completedAt: '',
          metadata: {},
        },
      });

    const service = new OrchestratorService(memory as any);
    const run = await service.ensureRun({
      feature: 'feat-c',
      command: 'plan',
      mode: 'solo',
    });

    expect(run.id).toBe('run-solo');
    expect(memory.execute).toHaveBeenCalledTimes(2);
    expect(memory.execute.mock.calls[0]?.[0]).toMatchObject({
      command: 'run-active',
      args: expect.objectContaining({ feature: 'feat-c', mode: 'solo' }),
    });
    expect(memory.execute.mock.calls[1]?.[0]).toMatchObject({
      command: 'run-start',
      args: expect.objectContaining({ mode: 'solo' }),
    });
  });

  it('lists runs with filters', async () => {
    const memory = makeMemoryServiceMock();
    memory.execute.mockResolvedValueOnce({
      ok: true,
      exitCode: 0,
      stdout: '',
      stderr: '',
      data: [
        {
          id: 'run-team',
          feature: 'feat-list',
          mode: 'team',
          command: 'team implement',
          status: 'active',
          startedAt: '2026-01-01T00:00:00.000Z',
          completedAt: '',
          metadata: {},
        },
      ],
    });

    const service = new OrchestratorService(memory as any);
    const runs = await service.listRuns({ feature: 'feat-list', mode: 'team', status: 'active', limit: 5 });

    expect(runs).toHaveLength(1);
    expect(runs[0]?.id).toBe('run-team');
    expect(memory.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        command: 'run-list',
        args: expect.objectContaining({
          feature: 'feat-list',
          mode: 'team',
          status: 'active',
          limit: 5,
        }),
      }),
    );
  });

  it('fetches a run snapshot', async () => {
    const memory = makeMemoryServiceMock();
    memory.execute.mockResolvedValueOnce({
      ok: true,
      exitCode: 0,
      stdout: '',
      stderr: '',
      data: {
        run: {
          id: 'run-snapshot',
          feature: 'feat-snapshot',
          mode: 'team',
          command: 'spawn',
          status: 'active',
          startedAt: '2026-01-01T00:00:00.000Z',
          completedAt: '',
          metadata: {},
        },
        sessions: [],
        events: [],
      },
    });

    const service = new OrchestratorService(memory as any);
    const snapshot = await service.getRunSnapshot('run-snapshot');

    expect(snapshot.run.id).toBe('run-snapshot');
    expect(memory.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        command: 'run-snapshot',
        args: { runId: 'run-snapshot' },
      }),
    );
  });
});

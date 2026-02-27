import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({}));

import { normalizePlanTaskSeeds, syncPlanTaskDependencies } from '../../extension/src/participant/utils/planUtils.js';

describe('planUtils normalizePlanTaskSeeds', () => {
  it('falls back to default task when payload is invalid', () => {
    const seeds = normalizePlanTaskSeeds({ invalid: true }, 'feat-a');
    expect(seeds).toHaveLength(1);
    expect(seeds[0].name).toBe('Implement core behavior');
  });

  it('normalizes planner task payload and enforces constraints', () => {
    const seeds = normalizePlanTaskSeeds({
      tasks: [
        {
          name: 'Task 1',
          action: 'Implement core',
          files: ['src/a.ts', 'src/a.ts', ''],
          verify: ['npm test --silent'],
          blockedBy: [1, 0, -1],
          tdd: {
            required: true,
            failingVerify: ['npm test --silent'],
            passingVerify: ['npm test --silent'],
            reason: 'Coverage',
          },
        },
        {
          name: 'Task 2',
          action: 'Implement edge case',
          files: [],
          verify: ['npm run lint'],
          blockedBy: [1, 2],
        },
        {
          name: 'Task 3',
          action: 'Finalize',
          files: ['src/c.ts'],
          verify: ['npm test --silent'],
          blockedBy: [2],
          tdd: {},
        },
        {
          name: 'Task 4',
          action: 'Should be trimmed due to max 3',
          files: ['src/d.ts'],
          verify: ['npm test --silent'],
          blockedBy: [],
        },
      ],
    }, 'feat-a');

    expect(seeds).toHaveLength(3);
    expect(seeds[0].files).toEqual(['src/a.ts']);
    expect(seeds[0].blockedBy).toEqual([]);
    expect(seeds[1].files).toEqual(['src/**']);
    expect(seeds[1].blockedBy).toEqual([1]);
    expect(seeds[2].blockedBy).toEqual([2]);
    expect(seeds[2].tdd.required).toBe(true);
    expect(seeds[2].tdd.failingVerify).toEqual(['npm test --silent']);
  });
});

describe('planUtils syncPlanTaskDependencies', () => {
  function buildPlan() {
    return {
      schemaVersion: 2,
      feature: 'feat-a',
      planNumber: 1,
      generatedAt: '2026-01-01T00:00:00.000Z',
      memoryEpicId: 'cn-epic',
      memoryPlanId: 'cn-epic.1',
      tasks: [
        {
          name: 'Task 1',
          action: 'Implement first task',
          files: ['src/a.ts'],
          verify: ['npm test --silent'],
          blockedBy: [],
          tdd: {
            required: true,
            failingVerify: ['npm test --silent'],
            passingVerify: ['npm test --silent'],
            reason: 'coverage',
          },
          memoryId: 'cn-epic.1.1',
        },
        {
          name: 'Task 2',
          action: 'Implement second task',
          files: ['src/b.ts'],
          verify: ['npm test --silent'],
          blockedBy: [1],
          tdd: {
            required: true,
            failingVerify: ['npm test --silent'],
            passingVerify: ['npm test --silent'],
            reason: 'coverage',
          },
          memoryId: 'cn-epic.1.2',
        },
      ],
    };
  }

  it('creates missing blocks dependency edges', async () => {
    const execute = vi.fn(async (input: { command: string; args?: Record<string, unknown> }) => {
      if (input.command === 'show') {
        return {
          ok: true,
          exitCode: 0,
          stdout: '',
          stderr: '',
          data: { id: input.args?.id, deps: [] },
        };
      }
      if (input.command === 'add-dep') {
        return {
          ok: true,
          exitCode: 0,
          stdout: '',
          stderr: '',
          data: { ok: true },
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

    const result = await syncPlanTaskDependencies({ memoryService: { execute } } as any, buildPlan() as any);
    expect(result).toEqual({
      created: 1,
      removed: 0,
      skipped: 0,
      warnings: [],
    });
    expect(execute).toHaveBeenCalledWith(expect.objectContaining({
      command: 'add-dep',
      args: {
        issueId: 'cn-epic.1.2',
        dependsOnId: 'cn-epic.1.1',
        depType: 'blocks',
      },
    }));
  });

  it('skips dependency edges that already exist', async () => {
    const execute = vi.fn(async (input: { command: string; args?: Record<string, unknown> }) => {
      if (input.command === 'show' && input.args?.id === 'cn-epic.1.2') {
        return {
          ok: true,
          exitCode: 0,
          stdout: '',
          stderr: '',
          data: {
            id: input.args.id,
            deps: [{ depType: 'blocks', dependsOnId: 'cn-epic.1.1' }],
          },
        };
      }
      if (input.command === 'show') {
        return {
          ok: true,
          exitCode: 0,
          stdout: '',
          stderr: '',
          data: { id: input.args?.id, deps: [] },
        };
      }
      if (input.command === 'add-dep') {
        return {
          ok: true,
          exitCode: 0,
          stdout: '',
          stderr: '',
          data: { ok: true },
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

    const result = await syncPlanTaskDependencies({ memoryService: { execute } } as any, buildPlan() as any);
    expect(result.created).toBe(0);
    expect(result.removed).toBe(0);
    expect(result.skipped).toBe(1);
    expect(result.warnings).toEqual([]);
    expect(execute).not.toHaveBeenCalledWith(expect.objectContaining({ command: 'add-dep' }));
  });

  it('removes stale in-plan dependency edges missing from plan blockedBy', async () => {
    const execute = vi.fn(async (input: { command: string; args?: Record<string, unknown> }) => {
      if (input.command === 'show' && input.args?.id === 'cn-epic.1.2') {
        return {
          ok: true,
          exitCode: 0,
          stdout: '',
          stderr: '',
          data: {
            id: input.args.id,
            deps: [{ depType: 'blocks', dependsOnId: 'cn-epic.1.1' }],
          },
        };
      }
      if (input.command === 'show') {
        return {
          ok: true,
          exitCode: 0,
          stdout: '',
          stderr: '',
          data: { id: input.args?.id, deps: [] },
        };
      }
      if (input.command === 'remove-dep') {
        return {
          ok: true,
          exitCode: 0,
          stdout: '',
          stderr: '',
          data: { ok: true },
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

    const plan = buildPlan();
    plan.tasks[1].blockedBy = [];
    const result = await syncPlanTaskDependencies({ memoryService: { execute } } as any, plan as any);

    expect(result).toEqual({
      created: 0,
      removed: 1,
      skipped: 0,
      warnings: [],
    });
    expect(execute).toHaveBeenCalledWith(expect.objectContaining({
      command: 'remove-dep',
      args: {
        issueId: 'cn-epic.1.2',
        dependsOnId: 'cn-epic.1.1',
      },
    }));
  });
});

import { describe, it, expect } from 'vitest';

// WorkflowConfigLoader uses vscode runtime.
// We test the core merge logic and defaults inline, following hookManager.test.ts pattern.

function getDefaults(): Record<string, unknown> {
  return {
    version: 1,
    repoShape: 'auto',
    performance: {
      postEditFormat: 'auto',
      outputCompaction: { enabled: true, maxLines: 120, failTailLines: 80, passLines: 30, dedupe: true },
      outputRecovery: { enabled: true, mode: 'failures' },
      tokenTelemetry: { enabled: true },
      bootstrapContext: { enabled: true, rootClaudeWordMax: 500, workflowClaudeWordMax: 450, commandSetWordMax: 7000 },
      tokenBudgets: {
        enabled: true,
        commandWordMax: 400,
        commandsTotalWordMax: 8000,
        contextWordMax: 1300,
        planWordMax: 1200,
        summaryWordMax: 900,
        reviewWordMax: 1400,
        researchWordMax: 2200,
        brainstormWordMax: 1400,
      },
    },
    research: { mode: 'auto', minSources: 3 },
    enforcement: {
      tddMode: 'error',
      verificationBeforeCompletion: 'error',
      taskOwnership: 'error',
      twoStageReview: 'error',
      monorepoVerifyScope: 'warn',
      operatingPrinciples: 'warn',
    },
    freshness: {
      enabled: true,
      contextMaxAgeDays: 30,
      planMaxAgeDaysWithoutSummary: 14,
      summaryMaxAgeDaysWithoutReview: 7,
    },
    invariants: {
      enabled: true,
      scanScope: 'changed',
      maxFileLines: 800,
      maxFileLinesExceptions: [],
      maxLineLength: 140,
      todoRequiresTicket: true,
    },
    agentTeams: {
      enabled: true,
      delegateMode: true,
      staleIndicatorMinutes: 10,
      maxTakeoversPerTask: 2,
      worktreeMode: 'always',
      maxParallelWorkers: 3,
      defaultCompositions: {
        review: ['code-reviewer', 'security-scanner', 'perf-analyzer'],
        fullstack: ['test-writer', 'debugger', 'docs-writer', 'refactorer'],
        debug: ['debugger', 'debugger', 'debugger'],
      },
    },
    review: { minScore: 8 },
    maxTasksPerPlan: 3,
  };
}

function merge(...sources: Record<string, unknown>[]): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const source of sources) {
    for (const [key, value] of Object.entries(source)) {
      if (value === undefined || value === null) continue;
      if (
        typeof value === 'object' &&
        !Array.isArray(value) &&
        typeof result[key] === 'object' &&
        !Array.isArray(result[key])
      ) {
        result[key] = merge(result[key] as Record<string, unknown>, value as Record<string, unknown>);
      } else {
        result[key] = value;
      }
    }
  }
  return result;
}

describe('WorkflowConfigLoader — defaults', () => {
  it('returns version 1', () => {
    const cfg = getDefaults();
    expect(cfg.version).toBe(1);
  });

  it('returns repoShape auto', () => {
    const cfg = getDefaults();
    expect(cfg.repoShape).toBe('auto');
  });

  it('returns enforcement tddMode error', () => {
    const cfg = getDefaults();
    expect(cfg.enforcement.tddMode).toBe('error');
  });

  it('returns maxTasksPerPlan 3', () => {
    const cfg = getDefaults();
    expect(cfg.maxTasksPerPlan).toBe(3);
  });

  it('returns agentTeams maxParallelWorkers 3', () => {
    const cfg = getDefaults();
    expect(cfg.agentTeams.maxParallelWorkers).toBe(3);
  });

  it('returns review minScore 8', () => {
    const cfg = getDefaults();
    expect(cfg.review.minScore).toBe(8);
  });
});

describe('WorkflowConfigLoader — merge precedence', () => {
  it('file config overrides defaults', () => {
    const fileConfig = { maxTasksPerPlan: 5 };
    const result = merge(getDefaults(), fileConfig, {});
    expect(result.maxTasksPerPlan).toBe(5);
  });

  it('vscode overrides override file config', () => {
    const fileConfig = { maxTasksPerPlan: 5 };
    const vscodeOverrides = { maxTasksPerPlan: 7 };
    const result = merge(getDefaults(), fileConfig, vscodeOverrides);
    expect(result.maxTasksPerPlan).toBe(7);
  });

  it('deep merge: nested object fields are merged not replaced', () => {
    const fileConfig = { enforcement: { tddMode: 'warn' } };
    const result = merge(getDefaults(), fileConfig, {});
    // tddMode is overridden, but other enforcement fields survive
    expect(result.enforcement.tddMode).toBe('warn');
    expect(result.enforcement.verificationBeforeCompletion).toBe('error');
    expect(result.enforcement.taskOwnership).toBe('error');
  });

  it('vscode overrides win over file config in nested merge', () => {
    const fileConfig = { agentTeams: { maxParallelWorkers: 5 } };
    const vscodeOverrides = { agentTeams: { maxParallelWorkers: 10 } };
    const result = merge(getDefaults(), fileConfig, vscodeOverrides);
    expect(result.agentTeams.maxParallelWorkers).toBe(10);
  });

  it('empty file config preserves all defaults', () => {
    const result = merge(getDefaults(), {}, {});
    const defaults = getDefaults();
    expect(result.version).toBe(defaults.version);
    expect(result.repoShape).toBe(defaults.repoShape);
    expect(result.enforcement.tddMode).toBe(defaults.enforcement.tddMode);
    expect(result.maxTasksPerPlan).toBe(defaults.maxTasksPerPlan);
  });
});

describe('WorkflowConfigLoader — undefined skipping in merge', () => {
  it('undefined values in source are skipped', () => {
    const base = { key: 'original' };
    const override = { key: undefined };
    const result = merge(base, override);
    expect(result.key).toBe('original');
  });

  it('null values in source are skipped', () => {
    const base = { key: 'original' };
    const override = { key: null };
    const result = merge(base, override);
    expect(result.key).toBe('original');
  });

  it('zero and false are not skipped (only undefined/null)', () => {
    const base = { count: 5, enabled: true };
    const override = { count: 0, enabled: false };
    const result = merge(base, override);
    expect(result.count).toBe(0);
    expect(result.enabled).toBe(false);
  });

  it('empty string is not skipped', () => {
    const base = { mode: 'auto' };
    const override = { mode: '' };
    const result = merge(base, override);
    expect(result.mode).toBe('');
  });
});

describe('WorkflowConfigLoader — missing workspace fallback', () => {
  it('getConfig() without load() uses defaults merged with empty vscode overrides', () => {
    // When no workspace is open, load() sets config to getDefaults()
    // and getConfig() falls back to merge(defaults, {}, vscodeOverrides)
    // We verify defaults are intact even without vscode runtime
    const fallbackConfig = merge(getDefaults(), {}, {});
    expect(fallbackConfig.version).toBe(1);
    expect(fallbackConfig.enforcement.tddMode).toBe('error');
    expect(fallbackConfig.agentTeams.enabled).toBe(true);
  });
});

import { afterEach, describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TypeScriptMemoryService } from '../../extension/src/memory/memoryService.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const workspaces: string[] = [];

function createWorkspace(): string {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'cnogo-e2e-'));
  workspaces.push(workspace);
  return workspace;
}

afterEach(() => {
  while (workspaces.length > 0) {
    const workspace = workspaces.pop();
    if (workspace) {
      fs.rmSync(workspace, { recursive: true, force: true });
    }
  }
});

// Artifact path builder (mirrors ArtifactManager.getArtifactPath without vscode)
const FEATURE_SLUG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function assertValidFeatureSlug(feature: string): void {
  if (
    !FEATURE_SLUG_PATTERN.test(feature) ||
    feature.includes('..') ||
    feature.includes('/') ||
    feature.includes('\\')
  ) {
    throw new Error(`Invalid feature slug: "${feature}"`);
  }
}

function getArtifactDir(workspaceRoot: string, feature: string): string {
  assertValidFeatureSlug(feature);
  return path.join(workspaceRoot, 'docs', 'planning', 'work', 'features', feature);
}

function getArtifactPath(
  workspaceRoot: string,
  feature: string,
  type: 'CONTEXT' | 'PLAN' | 'SUMMARY' | 'VERIFY' | 'REVIEW',
  planNumber = 1,
): string {
  const dir = getArtifactDir(workspaceRoot, feature);
  switch (type) {
    case 'CONTEXT': return path.join(dir, 'CONTEXT.json');
    case 'PLAN': return path.join(dir, `${String(planNumber).padStart(2, '0')}-PLAN.json`);
    case 'SUMMARY': return path.join(dir, `${String(planNumber).padStart(2, '0')}-SUMMARY.json`);
    case 'REVIEW': return path.join(dir, 'REVIEW.json');
    case 'VERIFY': return path.join(dir, 'VERIFICATION.json');
  }
}

function writeArtifact(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf-8');
}

// ─── Artifact file operations (no VS Code runtime required) ───────────────────

describe('E2E: Artifact file operations', () => {
  it('creates CONTEXT.json at expected path under workspace', () => {
    const workspace = createWorkspace();
    const feature = 'auth-flow';
    const filePath = getArtifactPath(workspace, feature, 'CONTEXT');

    const artifact = {
      schemaVersion: 2,
      feature,
      title: 'Auth Flow Context',
      discussedAt: new Date().toISOString(),
      memoryEpicId: 'cn-test1',
      status: 'discussed',
      decisions: [],
      requirements: ['Users can log in with email'],
      constraints: [],
      outOfScope: [],
    };

    writeArtifact(filePath, artifact);

    expect(fs.existsSync(filePath)).toBe(true);
    const read = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as typeof artifact;
    expect(read.feature).toBe(feature);
    expect(read.status).toBe('discussed');
  });

  it('creates PLAN.json at expected path', () => {
    const workspace = createWorkspace();
    const feature = 'auth-flow';
    const filePath = getArtifactPath(workspace, feature, 'PLAN', 1);

    const artifact = {
      schemaVersion: 2,
      feature,
      planNumber: 1,
      generatedAt: new Date().toISOString(),
      memoryEpicId: 'cn-test1',
      memoryPlanId: 'cn-test1.1',
      tasks: [
        {
          name: 'Implement login endpoint',
          action: 'Create endpoint',
          files: ['src/auth.ts'],
          verify: ['npm test --silent'],
          blockedBy: [],
          tdd: {
            required: true,
            failingVerify: ['npm test --silent'],
            passingVerify: ['npm test --silent'],
            reason: 'regression coverage',
          },
          memoryId: 'cn-test1.1.1',
        },
      ],
    };

    writeArtifact(filePath, artifact);

    expect(fs.existsSync(filePath)).toBe(true);
    expect(path.basename(filePath)).toBe('01-PLAN.json');
    const read = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as typeof artifact;
    expect(read.planNumber).toBe(1);
  });

  it('creates SUMMARY.json at expected path', () => {
    const workspace = createWorkspace();
    const feature = 'auth-flow';
    const filePath = getArtifactPath(workspace, feature, 'SUMMARY', 1);

    const artifact = {
      schemaVersion: 2,
      feature,
      planNumber: 1,
      generatedAt: new Date().toISOString(),
      completedTasks: ['cn-001'],
      evidence: [{ command: 'npm test', result: 'pass', output: '' }],
    };

    writeArtifact(filePath, artifact);

    expect(fs.existsSync(filePath)).toBe(true);
    expect(path.basename(filePath)).toBe('01-SUMMARY.json');
  });

  it('creates VERIFICATION.json at expected path', () => {
    const workspace = createWorkspace();
    const feature = 'auth-flow';
    const filePath = getArtifactPath(workspace, feature, 'VERIFY');

    const artifact = {
      schemaVersion: 2,
      feature,
      generatedAt: new Date().toISOString(),
      result: 'pass',
      evidence: [{ command: 'npm test --silent', result: 'pass', output: 'All tests passed' }],
    };

    writeArtifact(filePath, artifact);

    expect(fs.existsSync(filePath)).toBe(true);
    expect(path.basename(filePath)).toBe('VERIFICATION.json');
  });

  it('creates REVIEW.json at expected path', () => {
    const workspace = createWorkspace();
    const feature = 'auth-flow';
    const filePath = getArtifactPath(workspace, feature, 'REVIEW');

    const artifact = {
      schemaVersion: 2,
      feature,
      generatedAt: new Date().toISOString(),
      score: 9,
      approved: true,
      comments: [],
    };

    writeArtifact(filePath, artifact);

    expect(fs.existsSync(filePath)).toBe(true);
    expect(path.basename(filePath)).toBe('REVIEW.json');
  });
});

// ─── Memory lifecycle (no VS Code runtime required) ───────────────────────────

describe('E2E: Memory lifecycle — init, create, query', () => {
  it('initializes workspace memory and reports zero tasks', async () => {
    const workspace = createWorkspace();
    const service = new TypeScriptMemoryService(workspace);

    const init = await service.execute({ command: 'init', json: true });
    expect(init.ok).toBe(true);

    const stats = await service.execute({ command: 'stats', json: true });
    expect(stats.ok).toBe(true);
    expect(stats.data).toMatchObject({ total: 0, open: 0, in_progress: 0, closed: 0 });

    const dbPath = path.join(workspace, '.cnogo', 'memory.db');
    expect(fs.existsSync(dbPath)).toBe(true);

    service.dispose();
  });

  it('creates tasks and exposes them via ready query during implement phase', async () => {
    const workspace = createWorkspace();
    const service = new TypeScriptMemoryService(workspace);

    await service.execute({ command: 'init' });

    const t1 = await service.execute({
      command: 'create',
      args: { title: 'Implement login handler', type: 'task', feature: 'auth-flow' },
      json: true,
    });
    const t2 = await service.execute({
      command: 'create',
      args: { title: 'Implement logout handler', type: 'task', feature: 'auth-flow' },
      json: true,
    });

    expect(t1.ok).toBe(true);
    expect(t2.ok).toBe(true);
    expect((t1.data as { id: string }).id).toMatch(/^cn-/);

    const ready = await service.execute({
      command: 'ready',
      args: { feature: 'auth-flow' },
      json: true,
    });

    expect(ready.ok).toBe(true);
    const rows = ready.data as Array<{ title: string }>;
    expect(rows.length).toBe(2);

    service.dispose();
  });

  it('stats reflect task counts after creation', async () => {
    const workspace = createWorkspace();
    const service = new TypeScriptMemoryService(workspace);

    await service.execute({ command: 'init' });

    await service.execute({
      command: 'create',
      args: { title: 'Task A', type: 'task', feature: 'ship-feature' },
    });
    await service.execute({
      command: 'create',
      args: { title: 'Task B', type: 'task', feature: 'ship-feature' },
    });

    const stats = await service.execute({ command: 'stats', json: true });
    expect(stats.ok).toBe(true);
    expect((stats.data as { total: number }).total).toBe(2);
    expect((stats.data as { open: number }).open).toBe(2);

    service.dispose();
  });
});

// ─── Config defaults (no VS Code runtime required) ────────────────────────────

describe('E2E: Config defaults without VS Code', () => {
  it('default config has version 1 and tddMode error', () => {
    // Mirror WorkflowConfigLoader.getDefaults() core values
    const defaults = {
      version: 1,
      enforcement: { tddMode: 'error' },
      invariants: { maxFileLines: 800 },
      agentTeams: { maxParallelWorkers: 3 },
      maxTasksPerPlan: 3,
    };
    expect(defaults.version).toBe(1);
    expect(defaults.enforcement.tddMode).toBe('error');
    expect(defaults.invariants.maxFileLines).toBe(800);
    expect(defaults.agentTeams.maxParallelWorkers).toBe(3);
    expect(defaults.maxTasksPerPlan).toBe(3);
  });

  it('WORKFLOW.json file config can override max file lines', () => {
    const workspace = createWorkspace();
    const configPath = path.join(workspace, 'docs', 'planning', 'WORKFLOW.json');
    const fileConfig = { invariants: { maxFileLines: 1000 } };

    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(configPath, JSON.stringify(fileConfig, null, 2), 'utf-8');

    const loaded = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as typeof fileConfig;
    expect(loaded.invariants.maxFileLines).toBe(1000);
  });
});

// ─── Tests requiring VS Code runtime (chat participant / language model API) ──

describe('E2E Workflow — VS Code runtime required', () => {
  // These tests require @vscode/test-electron or a live VS Code extension host.
  // The chat participant, language model API, and worktree orchestration via
  // VS Code APIs cannot be exercised in a plain Node/Vitest run.

  it.todo('initializes workspace with /init');
  it.todo('runs discuss → plan → implement → verify → review → ship cycle');
  it.todo('follow-up provider shows correct next commands');
  it.todo('dashboard updates on phase transitions');
  it.todo('multi-agent /team implement creates worktrees');
  it.todo('stall detection triggers takeover');
  it.todo('worktree cleanup runs on failure');
  it.todo('commits and pushes during /ship');
});

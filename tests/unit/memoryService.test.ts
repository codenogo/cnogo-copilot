import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TypeScriptMemoryService } from '../../extension/src/memory/memoryService.js';

const workspaces: string[] = [];

function createWorkspace(): string {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'cnogo-memory-service-'));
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

describe('TypeScriptMemoryService', () => {
  it('returns workspace error when no workspace is open', async () => {
    const service = new TypeScriptMemoryService(undefined);

    const result = await service.execute({ command: 'prime' });

    expect(result.ok).toBe(false);
    expect(result.error).toBe('No workspace folder open');
    service.dispose();
  });

  it('bootstraps memory database and reports healthy stats', async () => {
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

  it('creates issue and exposes it via ready query', async () => {
    const workspace = createWorkspace();
    const service = new TypeScriptMemoryService(workspace);

    await service.execute({ command: 'init' });

    const created = await service.execute({
      command: 'create',
      args: {
        title: 'Implement auth flow',
        type: 'task',
        feature: 'auth-flow',
      },
      json: true,
    });

    expect(created.ok).toBe(true);
    expect((created.data as any).id).toMatch(/^cn-/);

    const ready = await service.execute({
      command: 'ready',
      args: { feature: 'auth-flow' },
      json: true,
    });

    expect(ready.ok).toBe(true);
    const rows = ready.data as Array<{ title: string }>;
    expect(rows.length).toBe(1);
    expect(rows[0].title).toBe('Implement auth flow');

    service.dispose();
  });

  it('normalizes engine errors into stable result shape', async () => {
    const workspace = createWorkspace();
    const service = new TypeScriptMemoryService(workspace);

    const result = await service.execute({
      command: 'show',
      args: { id: 'cn-missing' },
      json: true,
    });

    expect(result.ok).toBe(false);
    expect(result.exitCode).toBe(1);
    expect(result.error).toContain('Issue not found');

    service.dispose();
  });
});

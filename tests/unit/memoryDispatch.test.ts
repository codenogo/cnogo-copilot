import { describe, expect, it } from 'vitest';
import { dispatchMemoryCommand } from '../../extension/src/memory/core/dispatch.js';

describe('dispatchMemoryCommand', () => {
  it('returns non-zero failure when command payload has ok=false', async () => {
    const engine = {
      sessionMerge: () => ({ ok: false, error: 'merge conflict' }),
    } as any;

    const result = await dispatchMemoryCommand(engine, {
      command: 'session-merge',
      args: { runId: 'run-1' },
      json: true,
    });

    expect(result.ok).toBe(false);
    expect(result.exitCode).toBe(1);
    expect(result.error).toContain('merge conflict');
    expect(result.stdout).toContain('"ok": false');
  });
});

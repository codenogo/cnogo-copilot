import type { MemoryService } from '../../memory/memoryService.js';

export interface MemoryDeps {
  memoryService: MemoryService;
}

export async function memory(deps: MemoryDeps, command: string, args: Record<string, unknown> = {}, json: boolean = true): Promise<unknown> {
  const result = await deps.memoryService.execute({
    command: command as any,
    args,
    json,
  });
  if (!result.ok) {
    throw new Error((result.error ?? result.stderr) || `Memory command failed: ${command}`);
  }
  return result.data;
}

export async function ensureEpic(deps: MemoryDeps, feature: string, title: string): Promise<string> {
  const existing = await memory(deps, 'list', {
    feature,
    type: 'epic',
    limit: 1,
    status: 'open',
  }) as Array<{ id: string }>;

  if (existing.length > 0) {
    return existing[0].id;
  }

  const created = await memory(deps, 'create', {
    title,
    type: 'epic',
    feature,
    phase: 'discuss',
    labels: ['feature'],
  }) as { id: string };
  return created.id;
}

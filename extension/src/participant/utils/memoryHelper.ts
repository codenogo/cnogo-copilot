import type { MemoryService } from '../../memory/memoryService.js';
import type { MemoryCommandName } from '../../memory/core/types.js';

export interface MemoryDeps {
  memoryService: MemoryService;
}

interface MemoryIssueSummary {
  id: string;
  planNumber?: string;
}

interface MemoryIssueDetails {
  id: string;
  deps?: Array<{ depType?: string; dependsOnId?: string }>;
}

export async function memory(deps: MemoryDeps, command: string, args: Record<string, unknown> = {}, json: boolean = true): Promise<unknown> {
  const result = await deps.memoryService.execute({
    command: command as MemoryCommandName,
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

export async function ensurePlan(
  deps: MemoryDeps,
  feature: string,
  planNumber: number,
  memoryEpicId: string,
  title: string,
): Promise<string> {
  const requestedPlanNumber = String(planNumber).padStart(2, '0');
  const existing = await memory(deps, 'list', {
    feature,
    type: 'plan',
    status: 'open',
    limit: 100,
  }) as MemoryIssueSummary[];

  for (const candidate of existing) {
    if (candidate.planNumber !== requestedPlanNumber) continue;
    try {
      const details = await memory(deps, 'show', { id: candidate.id }) as MemoryIssueDetails;
      const linkedToEpic = (details.deps ?? []).some(
        (dep) => dep.depType === 'parent-child' && dep.dependsOnId === memoryEpicId,
      );
      if (linkedToEpic) {
        return candidate.id;
      }
    } catch {
      // Ignore stale ids and continue to create a fresh plan issue.
    }
  }

  const created = await memory(deps, 'create', {
    title,
    description: `Plan ${requestedPlanNumber} for feature ${feature}`,
    type: 'plan',
    feature,
    planNumber: requestedPlanNumber,
    phase: 'plan',
    parentId: memoryEpicId,
    labels: ['plan'],
  }) as { id: string };
  return created.id;
}

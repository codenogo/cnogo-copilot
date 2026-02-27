import * as vscode from 'vscode';
import type { ArtifactManager } from '../../artifacts/artifactManager.js';
import type { PlanArtifact } from '../../types/index.js';
import { memory } from './memoryHelper.js';
import type { MemoryDeps } from './memoryHelper.js';

export interface PlanTaskSeed {
  name: string;
  action: string;
  files: string[];
  verify: string[];
  blockedBy: number[];
  tdd: {
    required: boolean;
    failingVerify: string[];
    passingVerify: string[];
    reason: string;
  };
}

export interface PlanUtilsDeps extends MemoryDeps {
  artifactManager: ArtifactManager;
}

function parseString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseStringArray(value: unknown, max: number): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];

  for (const item of value) {
    const parsed = parseString(item);
    if (!parsed || result.includes(parsed)) continue;
    result.push(parsed);
    if (result.length >= max) break;
  }

  return result;
}

function parseBlockedBy(value: unknown, taskIndex: number): number[] {
  if (!Array.isArray(value)) return [];
  const result: number[] = [];

  for (const item of value) {
    if (typeof item !== 'number' || !Number.isInteger(item)) continue;
    if (item <= 0) continue;
    if (item === taskIndex + 1) continue;
    if (result.includes(item)) continue;
    result.push(item);
  }

  return result;
}

function fallbackPlanTask(feature: string): PlanTaskSeed {
  return {
    name: 'Implement core behavior',
    action: `Implement ${feature} functionality`,
    files: ['src/**'],
    verify: ['npm test --silent'],
    blockedBy: [],
    tdd: {
      required: true,
      failingVerify: ['npm test --silent'],
      passingVerify: ['npm test --silent'],
      reason: 'Guard functional behavior with tests',
    },
  };
}

export async function createDefaultPlanTasks(feature: string): Promise<PlanTaskSeed[]> {
  return [fallbackPlanTask(feature)];
}

export function normalizePlanTaskSeeds(raw: unknown, feature: string): PlanTaskSeed[] {
  const fallback = [fallbackPlanTask(feature)];
  let candidateTasks: unknown = raw;

  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    candidateTasks = (raw as Record<string, unknown>).tasks;
  }
  if (!Array.isArray(candidateTasks)) {
    return fallback;
  }

  const normalized: PlanTaskSeed[] = [];
  for (const [index, task] of candidateTasks.entries()) {
    if (!task || typeof task !== 'object' || Array.isArray(task)) continue;
    const item = task as Record<string, unknown>;

    const name = parseString(item.name);
    const action = parseString(item.action);
    if (!name || !action) continue;

    const verify = parseStringArray(item.verify, 8);
    if (verify.length === 0) continue;

    const files = parseStringArray(item.files, 20);
    const tddInput = item.tdd && typeof item.tdd === 'object' && !Array.isArray(item.tdd)
      ? item.tdd as Record<string, unknown>
      : {};
    const failingVerify = parseStringArray(tddInput.failingVerify, 8);
    const passingVerify = parseStringArray(tddInput.passingVerify, 8);

    normalized.push({
      name,
      action,
      files: files.length > 0 ? files : ['src/**'],
      verify,
      blockedBy: parseBlockedBy(item.blockedBy, index),
      tdd: {
        required: typeof tddInput.required === 'boolean' ? tddInput.required : true,
        failingVerify: failingVerify.length > 0 ? failingVerify : [...verify],
        passingVerify: passingVerify.length > 0 ? passingVerify : [...verify],
        reason: parseString(tddInput.reason) ?? 'Guard functional behavior with tests',
      },
    });

    if (normalized.length >= 3) break;
  }

  if (normalized.length === 0) return fallback;

  const maxTaskIndex = normalized.length;
  return normalized.map((task, index) => ({
    ...task,
    blockedBy: task.blockedBy.filter((depIndex) => depIndex >= 1 && depIndex <= maxTaskIndex && depIndex !== index + 1),
  }));
}

export async function generatePlanArtifact(
  deps: MemoryDeps,
  feature: string,
  planNumber: number,
  memoryEpicId: string,
  memoryPlanId: string,
  providedSeeds?: PlanTaskSeed[],
): Promise<PlanArtifact> {
  const seeds = providedSeeds && providedSeeds.length > 0
    ? providedSeeds
    : await createDefaultPlanTasks(feature);
  const tasks = [] as PlanArtifact['tasks'];

  for (const seed of seeds) {
    const issue = await memory(deps, 'create', {
      title: seed.name,
      description: seed.action,
      type: 'task',
      feature,
      planNumber: String(planNumber).padStart(2, '0'),
      phase: 'plan',
      parentId: memoryPlanId,
    }) as { id: string };

    tasks.push({
      ...seed,
      memoryId: issue.id,
    });
  }

  return {
    schemaVersion: 2,
    feature,
    planNumber,
    generatedAt: new Date().toISOString(),
    memoryEpicId,
    memoryPlanId,
    tasks,
  };
}

export async function ensurePlanTaskMemoryLinks(
  deps: MemoryDeps,
  feature: string,
  planNumber: number,
  memoryPlanId: string,
  plan: PlanArtifact,
): Promise<{ plan: PlanArtifact; created: number }> {
  let created = 0;
  const tasks: PlanArtifact['tasks'] = [];

  for (const task of plan.tasks) {
    let memoryId = task.memoryId;
    let existing = false;
    if (memoryId) {
      try {
        const issue = await memory(deps, 'show', { id: memoryId }) as {
          deps?: Array<{ depType?: string; dependsOnId?: string }>;
        };
        existing = (issue.deps ?? []).some(
          (dep) => dep.depType === 'parent-child' && dep.dependsOnId === memoryPlanId,
        );
      } catch {
        existing = false;
      }
    }

    if (!existing) {
      const issue = await memory(deps, 'create', {
        title: task.name,
        description: task.action,
        type: 'task',
        feature,
        planNumber: String(planNumber).padStart(2, '0'),
        phase: 'plan',
        parentId: memoryPlanId,
      }) as { id: string };
      memoryId = issue.id;
      created++;
    }

    tasks.push({
      ...task,
      memoryId,
    });
  }

  return {
    plan: {
      ...plan,
      tasks,
    },
    created,
  };
}

interface DependencySyncResult {
  created: number;
  removed: number;
  skipped: number;
  warnings: string[];
}

interface MemoryIssueDependency {
  depType?: string;
  dependsOnId?: string;
}

interface MemoryIssueDetail {
  deps?: MemoryIssueDependency[];
}

export async function syncPlanTaskDependencies(
  deps: MemoryDeps,
  plan: PlanArtifact,
): Promise<DependencySyncResult> {
  const warnings: string[] = [];
  const taskIds = new Set(plan.tasks.map((task) => task.memoryId));
  const existingBlockEdges = new Map<string, Set<string>>();
  const desiredBlockEdges = new Map<string, Set<string>>();
  const unavailableTasks = new Set<string>();

  for (const task of plan.tasks) {
    try {
      const issue = await memory(deps, 'show', { id: task.memoryId }) as MemoryIssueDetail;
      const blocks = new Set<string>();
      for (const dep of issue.deps ?? []) {
        if (dep.depType !== 'blocks') continue;
        if (!dep.dependsOnId) continue;
        blocks.add(dep.dependsOnId);
      }
      existingBlockEdges.set(task.memoryId, blocks);
    } catch {
      warnings.push(`Task ${task.memoryId} is missing from memory; dependency sync skipped for this task.`);
      existingBlockEdges.set(task.memoryId, new Set());
      unavailableTasks.add(task.memoryId);
    }
  }

  let created = 0;
  let removed = 0;
  let skipped = 0;

  for (const [index, task] of plan.tasks.entries()) {
    const desired = new Set<string>();
    if (!unavailableTasks.has(task.memoryId)) {
      for (const blockedIndex of task.blockedBy) {
        const requiredTask = plan.tasks[blockedIndex - 1];
        if (!requiredTask) {
          warnings.push(`Task ${index + 1} references blockedBy ${blockedIndex}, but this plan has only ${plan.tasks.length} tasks.`);
          continue;
        }
        if (unavailableTasks.has(requiredTask.memoryId)) {
          warnings.push(`Task ${index + 1} depends on unavailable memory issue ${requiredTask.memoryId}; edge creation skipped.`);
          continue;
        }
        if (!taskIds.has(requiredTask.memoryId)) {
          warnings.push(`Task ${index + 1} dependency target ${requiredTask.memoryId} not found in plan task set.`);
          continue;
        }
        desired.add(requiredTask.memoryId);
      }
    }
    desiredBlockEdges.set(task.memoryId, desired);
  }

  for (const [index, task] of plan.tasks.entries()) {
    if (unavailableTasks.has(task.memoryId)) {
      continue;
    }
    const taskEdges = existingBlockEdges.get(task.memoryId) ?? new Set<string>();
    const desiredEdges = desiredBlockEdges.get(task.memoryId) ?? new Set<string>();

    for (const desiredDependsOnId of desiredEdges) {
      if (taskEdges.has(desiredDependsOnId)) {
        skipped += 1;
        continue;
      }

      await memory(deps, 'add-dep', {
        issueId: task.memoryId,
        dependsOnId: desiredDependsOnId,
        depType: 'blocks',
      });
      taskEdges.add(desiredDependsOnId);
      created += 1;
    }

    for (const existingDependsOnId of taskEdges) {
      if (!taskIds.has(existingDependsOnId)) continue;
      if (desiredEdges.has(existingDependsOnId)) continue;

      await memory(deps, 'remove-dep', {
        issueId: task.memoryId,
        dependsOnId: existingDependsOnId,
      });
      removed += 1;
    }
  }

  return { created, removed, skipped, warnings };
}

export async function detectLatestPlanNumber(artifactManager: ArtifactManager, feature: string): Promise<number | null> {
  let artifactDir: string;
  try {
    artifactDir = artifactManager.getArtifactDir(feature);
  } catch {
    return null;
  }

  let entries: [string, vscode.FileType][];
  try {
    entries = await vscode.workspace.fs.readDirectory(vscode.Uri.file(artifactDir));
  } catch {
    return null;
  }

  let latest: number | null = null;
  for (const [name, fileType] of entries) {
    if (fileType !== vscode.FileType.File) continue;
    const match = /^(\d{2})-PLAN\.json$/.exec(name);
    if (!match) continue;
    const n = Number.parseInt(match[1], 10);
    if (!Number.isInteger(n)) continue;
    latest = latest === null ? n : Math.max(latest, n);
  }

  return latest;
}

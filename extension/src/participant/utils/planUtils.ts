import * as vscode from 'vscode';
import type { ArtifactManager } from '../../artifacts/artifactManager.js';
import type { PlanArtifact } from '../../types/index.js';
import { memory } from './memoryHelper.js';
import type { MemoryDeps } from './memoryHelper.js';

interface PlanTaskSeed {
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

export async function createDefaultPlanTasks(feature: string): Promise<PlanTaskSeed[]> {
  return [
    {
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
    },
  ];
}

export async function generatePlanArtifact(deps: MemoryDeps, feature: string, planNumber: number, memoryEpicId: string): Promise<PlanArtifact> {
  const seeds = await createDefaultPlanTasks(feature);
  const tasks = [] as PlanArtifact['tasks'];

  for (const seed of seeds) {
    const issue = await memory(deps, 'create', {
      title: seed.name,
      description: seed.action,
      type: 'task',
      feature,
      planNumber: String(planNumber).padStart(2, '0'),
      phase: 'plan',
      parentId: memoryEpicId,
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
    tasks,
  };
}

export async function ensurePlanTaskMemoryLinks(deps: MemoryDeps, feature: string, planNumber: number, memoryEpicId: string, plan: PlanArtifact): Promise<{ plan: PlanArtifact; created: number }> {
  let created = 0;
  const tasks: PlanArtifact['tasks'] = [];

  for (const task of plan.tasks) {
    let memoryId = task.memoryId;
    let existing = false;
    if (memoryId) {
      try {
        await memory(deps, 'show', { id: memoryId });
        existing = true;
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
        parentId: memoryEpicId,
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

import type { ArtifactManager } from '../../artifacts/artifactManager.js';
import type { PlanArtifact } from '../../types/index.js';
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
export declare function createDefaultPlanTasks(feature: string): Promise<PlanTaskSeed[]>;
export declare function normalizePlanTaskSeeds(raw: unknown, feature: string): PlanTaskSeed[];
export declare function generatePlanArtifact(deps: MemoryDeps, feature: string, planNumber: number, memoryEpicId: string, memoryPlanId: string, providedSeeds?: PlanTaskSeed[]): Promise<PlanArtifact>;
export declare function ensurePlanTaskMemoryLinks(deps: MemoryDeps, feature: string, planNumber: number, memoryPlanId: string, plan: PlanArtifact): Promise<{
    plan: PlanArtifact;
    created: number;
}>;
interface DependencySyncResult {
    created: number;
    removed: number;
    skipped: number;
    warnings: string[];
}
export declare function syncPlanTaskDependencies(deps: MemoryDeps, plan: PlanArtifact): Promise<DependencySyncResult>;
export declare function detectLatestPlanNumber(artifactManager: ArtifactManager, feature: string): Promise<number | null>;
export {};

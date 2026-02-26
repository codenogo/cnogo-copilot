import { WorkflowPhase } from '../types/index.js';
import { ArtifactManager } from '../artifacts/artifactManager.js';
interface TransitionOptions {
    guardPlanNumber?: number;
}
export declare class WorkflowStateMachine {
    private phase;
    private feature;
    private readonly artifactManager;
    private readonly listeners;
    constructor(artifactManager: ArtifactManager);
    getPhase(): WorkflowPhase;
    getFeature(): string | null;
    onTransition(listener: (from: WorkflowPhase, to: WorkflowPhase, feature: string) => void): void;
    /**
     * Get valid transitions from the current phase.
     */
    getValidTransitions(): WorkflowPhase[];
    /**
     * Check if a transition is valid without executing it.
     */
    canTransition(to: WorkflowPhase, feature?: string, options?: TransitionOptions): Promise<{
        allowed: boolean;
        reason?: string;
    }>;
    /**
     * Execute a phase transition.
     */
    transition(to: WorkflowPhase, feature?: string, options?: TransitionOptions): Promise<{
        ok: boolean;
        error?: string;
    }>;
    /**
     * Force-set the phase (for recovery/init).
     */
    forceSet(phase: WorkflowPhase, feature: string | null): void;
    /**
     * Reset to idle.
     */
    reset(): void;
    /**
     * Get suggested next command based on current phase.
     */
    getSuggestedNextCommand(): string | null;
}
export {};

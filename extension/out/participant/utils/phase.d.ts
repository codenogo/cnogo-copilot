import type { WorkflowStateMachine } from '../../orchestrator/workflowStateMachine.js';
import type { ResponseStreamer } from '../responseStreamer.js';
import type { WorkflowPhase } from '../../types/index.js';
export interface PhaseDeps {
    stateMachine: WorkflowStateMachine;
}
export declare function transitionPhase(deps: PhaseDeps, to: WorkflowPhase, feature: string, streamer: ResponseStreamer, options?: {
    guardPlanNumber?: number;
}): Promise<boolean>;
export declare function getWorkspaceRoot(): string;

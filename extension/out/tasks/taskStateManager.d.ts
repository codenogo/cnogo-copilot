import { ObjectType } from '../types/index.js';
export declare class TaskStateManager {
    /**
     * Check if a state transition is valid for the given issue type.
     */
    isValidTransition(issueType: ObjectType, from: string, to: string): boolean;
    /**
     * Get valid next states for a given issue type and current state.
     */
    getValidNextStates(issueType: ObjectType, currentState: string): string[];
    /**
     * Validate that an actor role can perform a transition.
     */
    canActorTransition(role: 'leader' | 'worker', issueType: ObjectType, from: string, to: string): {
        allowed: boolean;
        reason?: string;
    };
}

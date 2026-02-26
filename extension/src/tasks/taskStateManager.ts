import { TaskState, PlanEpicState, ObjectType } from '../types/index.js';

const TASK_TRANSITIONS: Record<TaskState, TaskState[]> = {
  open: ['in_progress'],
  in_progress: ['done_by_worker', 'open'],  // open = release
  done_by_worker: ['verified', 'in_progress'],  // in_progress = re-open
  verified: ['closed'],
  closed: [],
};

const PLAN_EPIC_TRANSITIONS: Record<PlanEpicState, PlanEpicState[]> = {
  open: ['ready_to_close'],
  ready_to_close: ['closed', 'open'],
  closed: [],
};

export class TaskStateManager {
  /**
   * Check if a state transition is valid for the given issue type.
   */
  isValidTransition(issueType: ObjectType, from: string, to: string): boolean {
    if (issueType === 'plan' || issueType === 'epic') {
      const valid = PLAN_EPIC_TRANSITIONS[from as PlanEpicState];
      return valid ? valid.includes(to as PlanEpicState) : false;
    }
    const valid = TASK_TRANSITIONS[from as TaskState];
    return valid ? valid.includes(to as TaskState) : false;
  }

  /**
   * Get valid next states for a given issue type and current state.
   */
  getValidNextStates(issueType: ObjectType, currentState: string): string[] {
    if (issueType === 'plan' || issueType === 'epic') {
      return PLAN_EPIC_TRANSITIONS[currentState as PlanEpicState] ?? [];
    }
    return TASK_TRANSITIONS[currentState as TaskState] ?? [];
  }

  /**
   * Validate that an actor role can perform a transition.
   */
  canActorTransition(role: 'leader' | 'worker', issueType: ObjectType, from: string, to: string): { allowed: boolean; reason?: string } {
    if (!this.isValidTransition(issueType, from, to)) {
      return { allowed: false, reason: `Invalid transition: ${from} → ${to} for ${issueType}` };
    }

    // Workers can only: claim (open → in_progress), report done (in_progress → done_by_worker)
    if (role === 'worker') {
      if (issueType === 'plan' || issueType === 'epic') {
        return { allowed: false, reason: 'Workers cannot modify plan/epic state' };
      }
      const workerAllowed = [
        ['open', 'in_progress'],
        ['in_progress', 'done_by_worker'],
      ];
      const isAllowed = workerAllowed.some(([f, t]) => f === from && t === to);
      if (!isAllowed) {
        return { allowed: false, reason: `Workers cannot transition ${from} → ${to}` };
      }
    }

    return { allowed: true };
  }
}

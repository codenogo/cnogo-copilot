"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WorkflowStateMachine = void 0;
const TRANSITIONS = [
    { from: 'idle', to: 'discuss' },
    { from: 'discuss', to: 'plan', guard: { artifact: 'CONTEXT' } },
    { from: 'plan', to: 'implement', guard: { artifact: 'PLAN' } },
    { from: 'implement', to: 'verify', guard: { artifact: 'SUMMARY', check: (d) => d.status === 'completed' } },
    { from: 'verify', to: 'review', guard: { artifact: 'VERIFY', check: (d) => d.result === 'pass' } },
    { from: 'review', to: 'ship', guard: { artifact: 'REVIEW', check: (d) => d.decision === 'pass' } },
    { from: 'review', to: 'implement', guard: { artifact: 'REVIEW', check: (d) => d.decision === 'fail' } },
    { from: 'ship', to: 'idle' },
    // Quick path shortcut
    { from: 'idle', to: 'implement' },
];
class WorkflowStateMachine {
    phase = 'idle';
    feature = null;
    artifactManager;
    listeners = [];
    constructor(artifactManager) {
        this.artifactManager = artifactManager;
    }
    getPhase() {
        return this.phase;
    }
    getFeature() {
        return this.feature;
    }
    onTransition(listener) {
        this.listeners.push(listener);
    }
    /**
     * Get valid transitions from the current phase.
     */
    getValidTransitions() {
        return TRANSITIONS
            .filter((t) => t.from === this.phase)
            .map((t) => t.to);
    }
    /**
     * Check if a transition is valid without executing it.
     */
    async canTransition(to, feature, options = {}) {
        const targetFeature = feature ?? this.feature;
        if (!targetFeature && to !== 'idle') {
            return { allowed: false, reason: 'No feature specified' };
        }
        const transition = TRANSITIONS.find((t) => t.from === this.phase && t.to === to);
        if (!transition) {
            return { allowed: false, reason: `Invalid transition: ${this.phase} → ${to}` };
        }
        if (transition.guard && targetFeature) {
            const guardPlanNumber = options.guardPlanNumber ?? transition.guard.planNumber;
            const exists = await this.artifactManager.exists(targetFeature, transition.guard.artifact, guardPlanNumber);
            if (!exists) {
                return { allowed: false, reason: `Required artifact ${transition.guard.artifact} not found for "${targetFeature}"` };
            }
            if (transition.guard.check) {
                const data = await this.artifactManager.read(targetFeature, transition.guard.artifact, guardPlanNumber);
                if (data && !transition.guard.check(data)) {
                    return { allowed: false, reason: `Guard check failed for ${transition.guard.artifact}` };
                }
            }
        }
        return { allowed: true };
    }
    /**
     * Execute a phase transition.
     */
    async transition(to, feature, options = {}) {
        const targetFeature = feature ?? this.feature ?? '';
        const check = await this.canTransition(to, targetFeature, options);
        if (!check.allowed) {
            return { ok: false, error: check.reason };
        }
        const from = this.phase;
        this.phase = to;
        this.feature = to === 'idle' ? null : targetFeature;
        for (const listener of this.listeners) {
            listener(from, to, targetFeature);
        }
        return { ok: true };
    }
    /**
     * Force-set the phase (for recovery/init).
     */
    forceSet(phase, feature) {
        this.phase = phase;
        this.feature = feature;
    }
    /**
     * Reset to idle.
     */
    reset() {
        this.phase = 'idle';
        this.feature = null;
    }
    /**
     * Get suggested next command based on current phase.
     */
    getSuggestedNextCommand() {
        const suggestions = {
            idle: '/discuss',
            discuss: '/plan',
            plan: '/implement',
            implement: '/verify',
            verify: '/review',
            review: '/ship',
            ship: null,
        };
        return suggestions[this.phase];
    }
}
exports.WorkflowStateMachine = WorkflowStateMachine;
//# sourceMappingURL=workflowStateMachine.js.map
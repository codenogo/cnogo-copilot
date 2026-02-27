"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FollowUpProvider = void 0;
class FollowUpProvider {
    stateMachine;
    constructor(stateMachine) {
        this.stateMachine = stateMachine;
    }
    provideFollowups(_result, _context, _token) {
        const phase = this.stateMachine.getPhase();
        const feature = this.stateMachine.getFeature() ?? '';
        const followups = [];
        // Always show status
        followups.push({
            participant: 'meridian.workflow',
            command: 'status',
            label: 'Show Status',
            prompt: '',
        });
        // Phase-specific follow-ups
        switch (phase) {
            case 'idle':
                followups.push({
                    participant: 'meridian.workflow',
                    command: 'discuss',
                    label: 'Start Discussion',
                    prompt: '',
                });
                followups.push({
                    participant: 'meridian.workflow',
                    command: 'quick',
                    label: 'Quick Task',
                    prompt: '',
                });
                break;
            case 'discuss':
                followups.push({
                    participant: 'meridian.workflow',
                    command: 'plan',
                    label: `Plan "${feature}"`,
                    prompt: feature,
                });
                break;
            case 'plan':
                followups.push({
                    participant: 'meridian.workflow',
                    command: 'graph',
                    label: `Graph "${feature}"`,
                    prompt: `${feature} 01`,
                });
                followups.push({
                    participant: 'meridian.workflow',
                    command: 'implement',
                    label: `Implement "${feature}"`,
                    prompt: `${feature} 01`,
                });
                followups.push({
                    participant: 'meridian.workflow',
                    command: 'team',
                    label: `Team Implement "${feature}"`,
                    prompt: `implement ${feature} 01`,
                });
                break;
            case 'implement':
                followups.push({
                    participant: 'meridian.workflow',
                    command: 'verify',
                    label: `Verify "${feature}"`,
                    prompt: feature,
                });
                break;
            case 'verify':
                followups.push({
                    participant: 'meridian.workflow',
                    command: 'review',
                    label: 'Start Review',
                    prompt: '',
                });
                break;
            case 'review':
                followups.push({
                    participant: 'meridian.workflow',
                    command: 'ship',
                    label: 'Ship It',
                    prompt: '',
                });
                followups.push({
                    participant: 'meridian.workflow',
                    command: 'implement',
                    label: 'Fix & Re-implement',
                    prompt: feature,
                });
                break;
            case 'ship':
                followups.push({
                    participant: 'meridian.workflow',
                    command: 'discuss',
                    label: 'Start Next Feature',
                    prompt: '',
                });
                break;
        }
        return followups;
    }
}
exports.FollowUpProvider = FollowUpProvider;
//# sourceMappingURL=followUpProvider.js.map
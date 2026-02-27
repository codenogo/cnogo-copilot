"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrchestratorService = void 0;
class OrchestratorService {
    memoryService;
    constructor(memoryService) {
        this.memoryService = memoryService;
    }
    async ensureRun(input) {
        if (input.runId) {
            return this.startRun(input);
        }
        if (input.feature?.trim()) {
            const active = await this.getActiveRun(input.feature, input.mode);
            if (active) {
                return active;
            }
        }
        return this.startRun(input);
    }
    async getActiveRun(feature, mode) {
        const data = await this.execute('run-active', {
            feature,
            mode,
        });
        return data ?? null;
    }
    async listRuns(input = {}) {
        return this.execute('run-list', {
            feature: input.feature,
            mode: input.mode,
            status: input.status,
            limit: input.limit,
        });
    }
    async startRun(input) {
        return this.execute('run-start', {
            runId: input.runId,
            feature: input.feature,
            mode: input.mode ?? 'team',
            command: input.command ?? '',
            metadata: input.metadata ?? {},
        });
    }
    async getRun(runId) {
        return this.execute('run-get', {
            runId,
        });
    }
    async getRunSnapshot(runId) {
        return this.execute('run-snapshot', {
            runId,
        });
    }
    async completeRun(input) {
        return this.execute('run-complete', {
            runId: input.runId,
            status: input.status ?? 'completed',
            metadata: input.metadata ?? {},
        });
    }
    async startAgentSession(input) {
        return this.execute('agent-session-start', {
            runId: input.runId,
            agentName: input.agentName,
            capability: input.capability ?? '',
            taskId: input.taskId ?? '',
            parentAgent: input.parentAgent ?? '',
            state: input.state ?? 'queued',
            turns: input.turns ?? 0,
            metadata: input.metadata ?? {},
        });
    }
    async completeAgentSession(input) {
        return this.execute('agent-session-complete', {
            sessionId: input.sessionId,
            state: input.state ?? 'done',
            metadata: input.metadata ?? {},
        });
    }
    async logEvent(input) {
        await this.execute('orchestrator-event', {
            runId: input.runId,
            eventType: input.eventType,
            level: input.level ?? 'info',
            sessionId: input.sessionId ?? '',
            agentName: input.agentName ?? '',
            data: input.data ?? {},
        });
    }
    async sendAgentMessage(input) {
        return this.execute('agent-message-send', {
            runId: input.runId,
            fromAgent: input.fromAgent,
            toAgent: input.toAgent,
            subject: input.subject ?? '',
            body: input.body ?? '',
            status: input.status ?? 'queued',
            metadata: input.metadata ?? {},
        });
    }
    async listAgentMessages(input) {
        return this.execute('agent-message-list', {
            runId: input.runId,
            fromAgent: input.fromAgent,
            toAgent: input.toAgent,
            status: input.status,
            limit: input.limit,
        });
    }
    async markAgentMessageRead(id) {
        return this.execute('agent-message-read', { id });
    }
    async execute(command, args) {
        const result = await this.memoryService.execute({
            command,
            args,
            json: true,
        });
        if (!result.ok) {
            const message = (result.error ?? result.stderr).trim() || `Orchestrator command failed: ${command}`;
            throw new Error(message);
        }
        return result.data;
    }
}
exports.OrchestratorService = OrchestratorService;
//# sourceMappingURL=orchestratorService.js.map
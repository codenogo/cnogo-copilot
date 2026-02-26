import { AgentName, AgentDefinition } from '../types/index.js';
/**
 * Manages agent-to-agent delegation and handoffs.
 *
 * Tracks which agents are available, their capabilities, and
 * handles the handoff protocol between agents.
 */
export declare class HandoffManager {
    private readonly agentDefinitions;
    private readonly activeHandoffs;
    constructor();
    private registerDefaultAgents;
    /**
     * Get an agent definition by name.
     */
    getAgent(name: AgentName): AgentDefinition | undefined;
    /**
     * Get all registered agents.
     */
    getAllAgents(): AgentDefinition[];
    /**
     * Check if a handoff from one agent to another is valid.
     */
    canHandoff(from: AgentName, to: AgentName): boolean;
    /**
     * Record a handoff between agents.
     */
    recordHandoff(from: AgentName, to: AgentName, reason: string, context?: Record<string, unknown>): string;
    /**
     * Complete a handoff.
     */
    completeHandoff(id: string, result?: Record<string, unknown>): void;
    /**
     * Get active (pending) handoffs.
     */
    getActiveHandoffs(): HandoffRecord[];
    /**
     * Get handoff history.
     */
    getHandoffHistory(): HandoffRecord[];
    /**
     * Select the best agent for a given task type.
     */
    selectAgent(taskType: 'implement' | 'debug' | 'resolve' | 'review' | 'plan' | 'orchestrate'): AgentName;
}
interface HandoffRecord {
    id: string;
    from: AgentName;
    to: AgentName;
    reason: string;
    context: Record<string, unknown>;
    timestamp: string;
    status: 'pending' | 'completed' | 'failed';
    result?: Record<string, unknown>;
}
export {};

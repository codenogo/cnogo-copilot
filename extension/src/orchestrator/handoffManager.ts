import { AgentName, AgentDefinition, AgentModel } from '../types/index.js';

/**
 * Manages agent-to-agent delegation and handoffs.
 *
 * Tracks which agents are available, their capabilities, and
 * handles the handoff protocol between agents.
 */
export class HandoffManager {
  private readonly agentDefinitions: Map<AgentName, AgentDefinition> = new Map();
  private readonly activeHandoffs: Map<string, HandoffRecord> = new Map();

  constructor() {
    this.registerDefaultAgents();
  }

  private registerDefaultAgents(): void {
    const agents: AgentDefinition[] = [
      {
        name: 'meridian-orchestrator',
        model: 'opus' as AgentModel,
        maxTurns: 50,
        tools: ['memory_create', 'memory_show', 'memory_claim', 'memory_close', 'memory_phase_get', 'memory_phase_set', 'memory_ready', 'memory_prime', 'memory_stats', 'memory_stalled', 'memory_graph', 'memory_session_setup', 'memory_session_merge', 'memory_session_cleanup', 'memory_takeover', 'artifact_validate', 'artifact_render', 'cnogo_terminal', 'cnogo_git'],
        handoffs: ['meridian-implementer', 'meridian-debugger', 'meridian-resolver', 'meridian-reviewer', 'meridian-planner'],
        role: 'Workflow coordinator, never writes code',
      },
      {
        name: 'meridian-implementer',
        model: 'sonnet' as AgentModel,
        maxTurns: 30,
        tools: ['memory_claim', 'memory_report_done', 'memory_show', 'cnogo_analyzeFile', 'cnogo_terminal', 'cnogo_runTests', 'cnogo_git'],
        handoffs: ['meridian-orchestrator'],
        role: 'Task executor with claim/verify/report-done lifecycle',
      },
      {
        name: 'meridian-debugger',
        model: 'opus' as AgentModel,
        maxTurns: 30,
        tools: ['cnogo_getDiagnostics', 'cnogo_analyzeFile', 'cnogo_terminal', 'cnogo_runTests', 'cnogo_git'],
        handoffs: ['meridian-orchestrator'],
        role: 'Root cause analysis specialist',
      },
      {
        name: 'meridian-resolver',
        model: 'opus' as AgentModel,
        maxTurns: 15,
        tools: ['memory_show', 'cnogo_analyzeFile', 'cnogo_terminal', 'cnogo_git'],
        handoffs: ['meridian-orchestrator'],
        role: 'Merge conflict resolution specialist',
      },
      {
        name: 'meridian-reviewer',
        model: 'opus' as AgentModel,
        maxTurns: 20,
        tools: ['cnogo_getDiagnostics', 'cnogo_analyzeFile', 'cnogo_annotate', 'artifact_validate', 'artifact_render', 'memory_show'],
        handoffs: ['meridian-orchestrator'],
        role: 'Two-stage code review specialist',
      },
      {
        name: 'meridian-planner',
        model: 'opus' as AgentModel,
        maxTurns: 25,
        tools: ['memory_create', 'memory_show', 'memory_prime', 'memory_ready', 'memory_phase_get', 'memory_phase_set', 'cnogo_analyzeFile', 'cnogo_artifact', 'memory_list'],
        handoffs: ['meridian-orchestrator', 'meridian-implementer'],
        role: 'Discussion and planning specialist',
      },
    ];

    for (const agent of agents) {
      this.agentDefinitions.set(agent.name, agent);
    }
  }

  /**
   * Get an agent definition by name.
   */
  getAgent(name: AgentName): AgentDefinition | undefined {
    return this.agentDefinitions.get(name);
  }

  /**
   * Get all registered agents.
   */
  getAllAgents(): AgentDefinition[] {
    return [...this.agentDefinitions.values()];
  }

  /**
   * Check if a handoff from one agent to another is valid.
   */
  canHandoff(from: AgentName, to: AgentName): boolean {
    const fromAgent = this.agentDefinitions.get(from);
    if (!fromAgent) return false;
    return fromAgent.handoffs.includes(to);
  }

  /**
   * Record a handoff between agents.
   */
  recordHandoff(
    from: AgentName,
    to: AgentName,
    reason: string,
    context: Record<string, unknown> = {},
  ): string {
    const id = `handoff-${Date.now().toString(36)}`;
    this.activeHandoffs.set(id, {
      id,
      from,
      to,
      reason,
      context,
      timestamp: new Date().toISOString(),
      status: 'pending',
    });
    return id;
  }

  /**
   * Complete a handoff.
   */
  completeHandoff(id: string, result: Record<string, unknown> = {}): void {
    const handoff = this.activeHandoffs.get(id);
    if (handoff) {
      handoff.status = 'completed';
      handoff.result = result;
    }
  }

  /**
   * Get active (pending) handoffs.
   */
  getActiveHandoffs(): HandoffRecord[] {
    return [...this.activeHandoffs.values()].filter((h) => h.status === 'pending');
  }

  /**
   * Get handoff history.
   */
  getHandoffHistory(): HandoffRecord[] {
    return [...this.activeHandoffs.values()];
  }

  /**
   * Select the best agent for a given task type.
   */
  selectAgent(taskType: 'implement' | 'debug' | 'resolve' | 'review' | 'plan' | 'orchestrate'): AgentName {
    const mapping: Record<string, AgentName> = {
      implement: 'meridian-implementer',
      debug: 'meridian-debugger',
      resolve: 'meridian-resolver',
      review: 'meridian-reviewer',
      plan: 'meridian-planner',
      orchestrate: 'meridian-orchestrator',
    };
    return mapping[taskType] ?? 'meridian-orchestrator';
  }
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

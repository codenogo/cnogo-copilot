import type { AgentModel, AgentName } from '../types/index.js';
import { HandoffManager } from './handoffManager.js';
export interface AgentProfile {
    name: AgentName;
    description: string;
    model: AgentModel;
    maxTurns: number;
    tools: string[];
    handoffs: AgentName[];
    prompt: string;
    sourcePath: string;
}
type FrontmatterValue = string | string[];
interface ParsedMarkdown {
    frontmatter: Record<string, FrontmatterValue>;
    body: string;
}
export declare function parseAgentMarkdown(markdown: string): ParsedMarkdown;
export declare class AgentProfileLoader {
    private readonly workspaceRoot;
    private readonly handoffManager;
    constructor(workspaceRoot: string | undefined, handoffManager: HandoffManager);
    load(agentName: AgentName): Promise<AgentProfile>;
}
export {};

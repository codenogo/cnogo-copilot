import * as vscode from 'vscode';
import type { AgentName } from '../types/index.js';
import { HandoffManager } from './handoffManager.js';
export interface AgentRunInput {
    agentName: AgentName;
    task: string;
    context?: Record<string, unknown>;
    maxTurns?: number;
    toolMode?: 'auto' | 'required';
    strictToolAvailability?: boolean;
}
export interface AgentRunResult {
    ok: boolean;
    text: string;
    error?: string;
    turns: number;
    toolCalls: number;
    invokedTools: string[];
    missingTools: string[];
    profilePath: string;
    model: {
        id: string;
        name: string;
        vendor: string;
        family: string;
        version: string;
    };
}
export declare class AgentRunner {
    private readonly profileLoader;
    constructor(workspaceRoot: string | undefined, handoffManager: HandoffManager);
    run(input: AgentRunInput, token: vscode.CancellationToken): Promise<AgentRunResult>;
    private selectModel;
}

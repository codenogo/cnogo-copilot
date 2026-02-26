import * as vscode from 'vscode';
import { WorkflowStateMachine } from '../orchestrator/workflowStateMachine.js';
import { WorkflowPhase, WorkerTask, AgentStatus } from '../types/index.js';
interface DashboardData {
    phase?: WorkflowPhase;
    feature?: string | null;
    tasks?: WorkerTask[];
    agents?: AgentStatus[];
    tokenUsage?: {
        input: number;
        output: number;
        cost: number;
    };
}
/**
 * WebviewPanel-based real-time progress dashboard.
 * Shows current phase, active tasks, agent status, and token usage.
 */
export declare class ProgressDashboard {
    private panel;
    private readonly context;
    private readonly stateMachine;
    private currentData;
    constructor(context: vscode.ExtensionContext, stateMachine: WorkflowStateMachine);
    /**
     * Show or focus the dashboard panel.
     */
    show(): void;
    /**
     * Update dashboard with new data.
     */
    update(data: DashboardData): void;
    /**
     * Refresh the webview content.
     */
    private refresh;
    private getHtml;
    private escapeHtml;
}
export {};

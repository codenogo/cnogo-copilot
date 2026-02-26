import * as vscode from 'vscode';
import { WorkflowStateMachine } from '../orchestrator/workflowStateMachine.js';
export declare class FollowUpProvider implements vscode.ChatFollowupProvider {
    private readonly stateMachine;
    constructor(stateMachine: WorkflowStateMachine);
    provideFollowups(_result: vscode.ChatResult, _context: vscode.ChatContext, _token: vscode.CancellationToken): vscode.ChatFollowup[];
}

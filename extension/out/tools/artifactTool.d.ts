import * as vscode from 'vscode';
import { ArtifactType } from '../types/index.js';
interface ArtifactInput {
    action: 'read' | 'write' | 'validate' | 'list' | 'render';
    feature: string;
    type?: ArtifactType;
    planNumber?: number;
    data?: Record<string, unknown>;
}
export declare class ArtifactTool implements vscode.LanguageModelTool<ArtifactInput> {
    readonly name = "cnogo_artifact";
    private readonly manager;
    constructor();
    invoke(options: vscode.LanguageModelToolInvocationOptions<ArtifactInput>, _token: vscode.CancellationToken): Promise<vscode.LanguageModelToolResult>;
    private text;
    private error;
    prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<ArtifactInput>, _token: vscode.CancellationToken): Promise<vscode.PreparedToolInvocation>;
}
export {};

import * as vscode from 'vscode';
import type { ArtifactType, ArtifactData } from '../types/index.js';
interface ArtifactInput {
    action: 'read' | 'write' | 'validate' | 'list' | 'render';
    feature: string;
    type?: ArtifactType;
    planNumber?: number;
    data?: ArtifactData;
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

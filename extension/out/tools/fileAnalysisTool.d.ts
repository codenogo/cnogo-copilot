import * as vscode from 'vscode';
interface FileAnalysisInput {
    path: string;
    startLine?: number;
    endLine?: number;
}
export declare class FileAnalysisTool implements vscode.LanguageModelTool<FileAnalysisInput> {
    readonly name = "cnogo_analyzeFile";
    invoke(options: vscode.LanguageModelToolInvocationOptions<FileAnalysisInput>, _token: vscode.CancellationToken): Promise<vscode.LanguageModelToolResult>;
    prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<FileAnalysisInput>, _token: vscode.CancellationToken): Promise<vscode.PreparedToolInvocation>;
}
export {};

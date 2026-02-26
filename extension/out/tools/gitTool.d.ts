import * as vscode from 'vscode';
interface GitInput {
    action: 'status' | 'diff' | 'log' | 'add' | 'commit' | 'branch' | 'checkout' | 'push';
    args?: string[];
    message?: string;
    files?: string[];
}
export declare class GitTool implements vscode.LanguageModelTool<GitInput> {
    readonly name = "cnogo_git";
    invoke(options: vscode.LanguageModelToolInvocationOptions<GitInput>, _token: vscode.CancellationToken): Promise<vscode.LanguageModelToolResult>;
    private getDangerReason;
    prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<GitInput>, _token: vscode.CancellationToken): Promise<vscode.PreparedToolInvocation>;
}
export {};

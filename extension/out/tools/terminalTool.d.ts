import * as vscode from 'vscode';
interface TerminalInput {
    command: string;
    cwd?: string;
    timeout?: number;
}
export declare class TerminalTool implements vscode.LanguageModelTool<TerminalInput> {
    readonly name = "cnogo_terminal";
    invoke(options: vscode.LanguageModelToolInvocationOptions<TerminalInput>, _token: vscode.CancellationToken): Promise<vscode.LanguageModelToolResult>;
    private isDangerous;
    private executeCommand;
    prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<TerminalInput>, _token: vscode.CancellationToken): Promise<vscode.PreparedToolInvocation>;
}
export {};

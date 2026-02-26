import * as vscode from 'vscode';
export declare class DiagnosticsTool implements vscode.LanguageModelTool<{
    uri?: string;
}> {
    readonly name = "cnogo_getDiagnostics";
    invoke(options: vscode.LanguageModelToolInvocationOptions<{
        uri?: string;
    }>, _token: vscode.CancellationToken): Promise<vscode.LanguageModelToolResult>;
    prepareInvocation(_options: vscode.LanguageModelToolInvocationPrepareOptions<{
        uri?: string;
    }>, _token: vscode.CancellationToken): Promise<vscode.PreparedToolInvocation>;
}

import * as vscode from 'vscode';
interface TestRunnerInput {
    pattern?: string;
    file?: string;
}
export declare class TestRunnerTool implements vscode.LanguageModelTool<TestRunnerInput> {
    readonly name = "cnogo_runTests";
    invoke(options: vscode.LanguageModelToolInvocationOptions<TestRunnerInput>, token: vscode.CancellationToken): Promise<vscode.LanguageModelToolResult>;
    private resolveRunner;
    private detectPackageManager;
    private nodeTestFilters;
    private executeCommand;
    private compactOutput;
    private fileExists;
    private readJson;
    prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<TestRunnerInput>, _token: vscode.CancellationToken): Promise<vscode.PreparedToolInvocation>;
}
export {};

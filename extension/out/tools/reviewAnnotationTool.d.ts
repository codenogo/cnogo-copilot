import * as vscode from 'vscode';
interface AnnotationInput {
    file: string;
    line: number;
    message: string;
    severity: 'error' | 'warning' | 'info';
    axis?: string;
}
export declare class ReviewAnnotationTool implements vscode.LanguageModelTool<AnnotationInput> {
    readonly name = "cnogo_annotate";
    private readonly collection;
    constructor();
    invoke(options: vscode.LanguageModelToolInvocationOptions<AnnotationInput>, _token: vscode.CancellationToken): Promise<vscode.LanguageModelToolResult>;
    prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<AnnotationInput>, _token: vscode.CancellationToken): Promise<vscode.PreparedToolInvocation>;
    /**
     * Clear all review annotations.
     */
    clearAnnotations(): void;
    dispose(): void;
}
export {};

import * as vscode from 'vscode';
import type { MemoryService, MemoryQuery } from '../memory/memoryService.js';
interface MemoryQueryInput {
    query: MemoryQuery;
    id?: string;
    feature?: string;
    status?: string;
    type?: string;
    limit?: number;
}
export declare class MemoryQueryTool implements vscode.LanguageModelTool<MemoryQueryInput> {
    readonly name = "cnogo_memoryQuery";
    private readonly memoryService;
    constructor(memoryService: MemoryService);
    invoke(options: vscode.LanguageModelToolInvocationOptions<MemoryQueryInput>, _token: vscode.CancellationToken): Promise<vscode.LanguageModelToolResult>;
    prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<MemoryQueryInput>, _token: vscode.CancellationToken): Promise<vscode.PreparedToolInvocation>;
}
export {};

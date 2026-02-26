import * as vscode from 'vscode';
import type { MemoryService } from '../memory/memoryService.js';
import type { MemoryCommandName } from '../memory/core/types.js';
interface GenericMemoryToolInput {
    [key: string]: unknown;
}
export declare class MemoryCommandTool implements vscode.LanguageModelTool<GenericMemoryToolInput> {
    readonly name: string;
    private readonly command;
    private readonly memoryService;
    constructor(name: string, command: MemoryCommandName, memoryService: MemoryService);
    invoke(options: vscode.LanguageModelToolInvocationOptions<GenericMemoryToolInput>, _token: vscode.CancellationToken): Promise<vscode.LanguageModelToolResult>;
    prepareInvocation(_options: vscode.LanguageModelToolInvocationPrepareOptions<GenericMemoryToolInput>, _token: vscode.CancellationToken): Promise<vscode.PreparedToolInvocation>;
}
export {};

import * as vscode from 'vscode';
import type { MemoryService } from '../memory/memoryService.js';
interface ToolDependencies {
    memoryService: MemoryService;
}
export declare function registerAllTools(_context: vscode.ExtensionContext, deps: ToolDependencies): vscode.Disposable[];
export {};

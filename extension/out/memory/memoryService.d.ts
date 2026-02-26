import type { MemoryCommandInput, MemoryCommandName, MemoryCommandResult } from './core/types.js';
export type MemoryQuery = 'ready' | 'prime' | 'stats' | 'stalled' | 'show' | 'list';
export interface MemoryCommand extends MemoryCommandInput {
    command: MemoryCommandName;
    args?: Record<string, unknown>;
    json?: boolean;
}
export interface MemoryResult extends MemoryCommandResult {
    ok: boolean;
    stdout: string;
    stderr: string;
    error?: string;
    exitCode: number;
    data?: unknown;
}
export interface MemoryService {
    execute(command: MemoryCommand): Promise<MemoryResult>;
    health(): Record<string, unknown>;
    dispose(): void;
}
export declare class TypeScriptMemoryService implements MemoryService {
    private readonly workspaceRoot;
    private readonly engine;
    constructor(workspaceRoot: string | undefined);
    execute(command: MemoryCommand): Promise<MemoryResult>;
    health(): Record<string, unknown>;
    dispose(): void;
}

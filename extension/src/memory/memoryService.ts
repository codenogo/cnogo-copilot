import type { MemoryCommandInput, MemoryCommandName, MemoryCommandResult } from './core/types.js';
import { MemoryEngine } from './core/engine.js';
import { dispatchMemoryCommand } from './core/dispatch.js';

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

export class TypeScriptMemoryService implements MemoryService {
  private readonly workspaceRoot: string | undefined;
  private readonly engine: MemoryEngine | null;

  constructor(workspaceRoot: string | undefined) {
    this.workspaceRoot = workspaceRoot;
    this.engine = workspaceRoot ? new MemoryEngine(workspaceRoot) : null;
  }

  async execute(command: MemoryCommand): Promise<MemoryResult> {
    if (!this.workspaceRoot || !this.engine) {
      return {
        ok: false,
        stdout: '',
        stderr: '',
        error: 'No workspace folder open',
        exitCode: 1,
      };
    }

    return dispatchMemoryCommand(this.engine, command);
  }

  health(): Record<string, unknown> {
    if (!this.engine) {
      return {
        ok: false,
        error: 'No workspace folder open',
      };
    }

    return {
      ok: true,
      backend: 'typescript-sqlite',
      ...this.engine.health(),
    };
  }

  dispose(): void {
    this.engine?.dispose();
  }
}

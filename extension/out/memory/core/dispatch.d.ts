import { MemoryEngine } from './engine.js';
import type { MemoryCommandInput, MemoryCommandResult } from './types.js';
export declare function dispatchMemoryCommand(engine: MemoryEngine, input: MemoryCommandInput): Promise<MemoryCommandResult>;

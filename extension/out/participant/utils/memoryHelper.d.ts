import type { MemoryService } from '../../memory/memoryService.js';
import type { MemoryCommandName } from '../../memory/core/types.js';
export interface MemoryDeps {
    memoryService: MemoryService;
}
export declare function memory(deps: MemoryDeps, command: MemoryCommandName, args?: Record<string, unknown>, json?: boolean): Promise<unknown>;
export declare function ensureEpic(deps: MemoryDeps, feature: string, title: string): Promise<string>;
export declare function ensurePlan(deps: MemoryDeps, feature: string, planNumber: number, memoryEpicId: string, title: string): Promise<string>;

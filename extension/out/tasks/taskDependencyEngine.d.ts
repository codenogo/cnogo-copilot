/**
 * Task Dependency Engine — TypeScript port of cnogo's graph.py.
 *
 * Provides:
 * - Topological ordering (Kahn's algorithm)
 * - Cycle detection (Tarjan's SCC)
 * - Blocked cache materialization (transitive closure)
 * - Ready-task detection for parallel dispatch
 */
export interface TaskNode {
    id: string;
    status: 'open' | 'in_progress' | 'closed';
}
export interface TaskEdge {
    from: string;
    to: string;
    type: 'blocks' | 'parent-child' | 'related' | 'discovered-from';
}
export declare class TaskDependencyEngine {
    private nodes;
    private edges;
    private blockedCache;
    /**
     * Load nodes and edges from external data.
     */
    load(nodes: TaskNode[], edges: TaskEdge[]): void;
    addNode(node: TaskNode): void;
    addEdge(edge: TaskEdge): {
        ok: boolean;
        error?: string;
    };
    /**
     * Rebuild the blocked cache using transitive closure.
     * Mirrors graph.py rebuild_blocked_cache().
     */
    rebuildBlockedCache(): void;
    /**
     * Check if adding from → to would create a cycle.
     * DFS from 'to' following outgoing edges; if we reach 'from', cycle exists.
     */
    wouldCreateCycle(from: string, to: string): boolean;
    /**
     * Topological ordering using Kahn's algorithm.
     * Returns issue IDs in execution order (dependencies first).
     */
    topologicalOrder(): string[];
    /**
     * Find all cycles using Tarjan's SCC algorithm.
     * Returns strongly connected components with size > 1.
     */
    findCycles(): string[][];
    /**
     * Get tasks that are ready for execution (unblocked + open).
     */
    getReadyTasks(): string[];
    /**
     * Check if a specific task is blocked.
     */
    isBlocked(taskId: string): boolean;
    /**
     * Get all direct blockers of a task.
     */
    getBlockers(taskId: string): string[];
    /**
     * Get all tasks blocked by a given task.
     */
    getBlockedBy(taskId: string): string[];
    /**
     * Mark a task as closed and rebuild the blocked cache.
     */
    closeTask(taskId: string): void;
    /**
     * Get node count and edge count.
     */
    getStats(): {
        nodes: number;
        edges: number;
        blocked: number;
        ready: number;
        cycles: number;
    };
}

"use strict";
/**
 * Task Dependency Engine — TypeScript port of cnogo's graph.py.
 *
 * Provides:
 * - Topological ordering (Kahn's algorithm)
 * - Cycle detection (Tarjan's SCC)
 * - Blocked cache materialization (transitive closure)
 * - Ready-task detection for parallel dispatch
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.TaskDependencyEngine = void 0;
const MAX_ITERATIONS = 10_000;
class TaskDependencyEngine {
    nodes = new Map();
    edges = [];
    blockedCache = new Set();
    /**
     * Load nodes and edges from external data.
     */
    load(nodes, edges) {
        this.nodes.clear();
        this.edges = [];
        for (const node of nodes) {
            this.nodes.set(node.id, node);
        }
        this.edges = [...edges];
        this.rebuildBlockedCache();
    }
    addNode(node) {
        this.nodes.set(node.id, node);
    }
    addEdge(edge) {
        if (this.wouldCreateCycle(edge.from, edge.to)) {
            return { ok: false, error: `Adding edge ${edge.from} → ${edge.to} would create a cycle` };
        }
        this.edges.push(edge);
        this.rebuildBlockedCache();
        return { ok: true };
    }
    /**
     * Rebuild the blocked cache using transitive closure.
     * Mirrors graph.py rebuild_blocked_cache().
     */
    rebuildBlockedCache() {
        const blocked = new Set();
        // Step 1: Direct blocking — 'blocks' edges on non-closed issues
        for (const edge of this.edges) {
            if (edge.type !== 'blocks')
                continue;
            const blocker = this.nodes.get(edge.to);
            const blockedNode = this.nodes.get(edge.from);
            if (!blocker || !blockedNode)
                continue;
            if (blocker.status === 'closed' || blockedNode.status === 'closed')
                continue;
            blocked.add(edge.from);
        }
        // Step 2: Transitive closure via 'blocks' and 'parent-child' edges
        for (let i = 0; i < MAX_ITERATIONS; i++) {
            let added = 0;
            for (const edge of this.edges) {
                if (edge.type !== 'blocks' && edge.type !== 'parent-child')
                    continue;
                if (!blocked.has(edge.to))
                    continue;
                const node = this.nodes.get(edge.from);
                if (!node || node.status === 'closed')
                    continue;
                if (blocked.has(edge.from))
                    continue;
                blocked.add(edge.from);
                added++;
            }
            if (added === 0)
                break;
        }
        this.blockedCache = blocked;
    }
    /**
     * Check if adding from → to would create a cycle.
     * DFS from 'to' following outgoing edges; if we reach 'from', cycle exists.
     */
    wouldCreateCycle(from, to) {
        const visited = new Set();
        const stack = [to];
        let iterations = 0;
        while (stack.length > 0) {
            iterations++;
            if (iterations > MAX_ITERATIONS) {
                throw new Error(`Cycle detection exceeded ${MAX_ITERATIONS} iterations`);
            }
            const current = stack.pop();
            if (current === from)
                return true;
            if (visited.has(current))
                continue;
            visited.add(current);
            for (const edge of this.edges) {
                if (edge.from === current) {
                    stack.push(edge.to);
                }
            }
        }
        return false;
    }
    /**
     * Topological ordering using Kahn's algorithm.
     * Returns issue IDs in execution order (dependencies first).
     */
    topologicalOrder() {
        const activeIds = new Set();
        for (const [id, node] of this.nodes) {
            if (node.status !== 'closed')
                activeIds.add(id);
        }
        const inDegree = new Map();
        const adj = new Map();
        for (const id of activeIds) {
            inDegree.set(id, 0);
            adj.set(id, []);
        }
        for (const edge of this.edges) {
            if (edge.type !== 'blocks' && edge.type !== 'parent-child')
                continue;
            if (!activeIds.has(edge.from) || !activeIds.has(edge.to))
                continue;
            inDegree.set(edge.from, (inDegree.get(edge.from) ?? 0) + 1);
            adj.get(edge.to)?.push(edge.from);
        }
        // Start with zero in-degree nodes, sorted for determinism
        const queue = [...inDegree.entries()]
            .filter(([, deg]) => deg === 0)
            .map(([id]) => id)
            .sort();
        const result = [];
        while (queue.length > 0) {
            const current = queue.shift();
            result.push(current);
            for (const neighbor of (adj.get(current) ?? []).sort()) {
                const newDeg = (inDegree.get(neighbor) ?? 1) - 1;
                inDegree.set(neighbor, newDeg);
                if (newDeg === 0) {
                    queue.push(neighbor);
                }
            }
        }
        return result;
    }
    /**
     * Find all cycles using Tarjan's SCC algorithm.
     * Returns strongly connected components with size > 1.
     */
    findCycles() {
        const activeIds = [];
        for (const [id, node] of this.nodes) {
            if (node.status !== 'closed')
                activeIds.push(id);
        }
        // Build adjacency: from → [to] (dependency direction)
        const adj = new Map();
        for (const id of activeIds)
            adj.set(id, []);
        for (const edge of this.edges) {
            if (edge.type !== 'blocks' && edge.type !== 'parent-child')
                continue;
            adj.get(edge.from)?.push(edge.to);
        }
        // Tarjan's SCC
        let indexCounter = 0;
        const stack = [];
        const onStack = new Set();
        const nodeIndex = new Map();
        const lowlink = new Map();
        const sccs = [];
        function strongconnect(v) {
            nodeIndex.set(v, indexCounter);
            lowlink.set(v, indexCounter);
            indexCounter++;
            stack.push(v);
            onStack.add(v);
            for (const w of adj.get(v) ?? []) {
                if (!nodeIndex.has(w)) {
                    strongconnect(w);
                    lowlink.set(v, Math.min(lowlink.get(v), lowlink.get(w)));
                }
                else if (onStack.has(w)) {
                    lowlink.set(v, Math.min(lowlink.get(v), nodeIndex.get(w)));
                }
            }
            if (lowlink.get(v) === nodeIndex.get(v)) {
                const component = [];
                let w;
                do {
                    w = stack.pop();
                    onStack.delete(w);
                    component.push(w);
                } while (w !== v);
                if (component.length > 1) {
                    sccs.push(component);
                }
            }
        }
        for (const v of activeIds) {
            if (!nodeIndex.has(v))
                strongconnect(v);
        }
        return sccs;
    }
    /**
     * Get tasks that are ready for execution (unblocked + open).
     */
    getReadyTasks() {
        const ready = [];
        for (const [id, node] of this.nodes) {
            if (node.status === 'open' && !this.blockedCache.has(id)) {
                ready.push(id);
            }
        }
        return ready.sort();
    }
    /**
     * Check if a specific task is blocked.
     */
    isBlocked(taskId) {
        return this.blockedCache.has(taskId);
    }
    /**
     * Get all direct blockers of a task.
     */
    getBlockers(taskId) {
        return this.edges
            .filter((e) => e.from === taskId && (e.type === 'blocks' || e.type === 'parent-child'))
            .map((e) => e.to)
            .filter((id) => {
            const node = this.nodes.get(id);
            return node && node.status !== 'closed';
        });
    }
    /**
     * Get all tasks blocked by a given task.
     */
    getBlockedBy(taskId) {
        return this.edges
            .filter((e) => e.to === taskId && (e.type === 'blocks' || e.type === 'parent-child'))
            .map((e) => e.from)
            .filter((id) => {
            const node = this.nodes.get(id);
            return node && node.status !== 'closed';
        });
    }
    /**
     * Mark a task as closed and rebuild the blocked cache.
     */
    closeTask(taskId) {
        const node = this.nodes.get(taskId);
        if (node) {
            node.status = 'closed';
            this.rebuildBlockedCache();
        }
    }
    /**
     * Get node count and edge count.
     */
    getStats() {
        return {
            nodes: this.nodes.size,
            edges: this.edges.length,
            blocked: this.blockedCache.size,
            ready: this.getReadyTasks().length,
            cycles: this.findCycles().length,
        };
    }
}
exports.TaskDependencyEngine = TaskDependencyEngine;
//# sourceMappingURL=taskDependencyEngine.js.map
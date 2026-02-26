import { describe, it, expect, beforeEach } from 'vitest';
import { TaskDependencyEngine, TaskNode, TaskEdge } from '../../extension/src/tasks/taskDependencyEngine.js';

describe('TaskDependencyEngine', () => {
  let engine: TaskDependencyEngine;

  beforeEach(() => {
    engine = new TaskDependencyEngine();
  });

  describe('topological ordering', () => {
    it('returns empty for no nodes', () => {
      engine.load([], []);
      expect(engine.topologicalOrder()).toEqual([]);
    });

    it('returns single node', () => {
      engine.load([{ id: 'a', status: 'open' }], []);
      expect(engine.topologicalOrder()).toEqual(['a']);
    });

    it('orders dependencies first', () => {
      const nodes: TaskNode[] = [
        { id: 'a', status: 'open' },
        { id: 'b', status: 'open' },
        { id: 'c', status: 'open' },
      ];
      const edges: TaskEdge[] = [
        { from: 'b', to: 'a', type: 'blocks' },  // b depends on a
        { from: 'c', to: 'b', type: 'blocks' },  // c depends on b
      ];
      engine.load(nodes, edges);
      const order = engine.topologicalOrder();
      expect(order.indexOf('a')).toBeLessThan(order.indexOf('b'));
      expect(order.indexOf('b')).toBeLessThan(order.indexOf('c'));
    });

    it('excludes closed nodes', () => {
      const nodes: TaskNode[] = [
        { id: 'a', status: 'closed' },
        { id: 'b', status: 'open' },
      ];
      engine.load(nodes, []);
      expect(engine.topologicalOrder()).toEqual(['b']);
    });
  });

  describe('cycle detection', () => {
    it('detects no cycles in DAG', () => {
      const nodes: TaskNode[] = [
        { id: 'a', status: 'open' },
        { id: 'b', status: 'open' },
      ];
      const edges: TaskEdge[] = [
        { from: 'b', to: 'a', type: 'blocks' },
      ];
      engine.load(nodes, edges);
      expect(engine.findCycles()).toEqual([]);
    });

    it('detects simple cycle', () => {
      const nodes: TaskNode[] = [
        { id: 'a', status: 'open' },
        { id: 'b', status: 'open' },
      ];
      const edges: TaskEdge[] = [
        { from: 'a', to: 'b', type: 'blocks' },
        { from: 'b', to: 'a', type: 'blocks' },
      ];
      engine.load(nodes, edges);
      const cycles = engine.findCycles();
      expect(cycles.length).toBe(1);
      expect(cycles[0]).toContain('a');
      expect(cycles[0]).toContain('b');
    });

    it('detects triangle cycle', () => {
      const nodes: TaskNode[] = [
        { id: 'a', status: 'open' },
        { id: 'b', status: 'open' },
        { id: 'c', status: 'open' },
      ];
      const edges: TaskEdge[] = [
        { from: 'a', to: 'b', type: 'blocks' },
        { from: 'b', to: 'c', type: 'blocks' },
        { from: 'c', to: 'a', type: 'blocks' },
      ];
      engine.load(nodes, edges);
      const cycles = engine.findCycles();
      expect(cycles.length).toBe(1);
      expect(cycles[0].length).toBe(3);
    });
  });

  describe('wouldCreateCycle', () => {
    it('prevents cycle-creating edge', () => {
      const nodes: TaskNode[] = [
        { id: 'a', status: 'open' },
        { id: 'b', status: 'open' },
      ];
      const edges: TaskEdge[] = [
        { from: 'a', to: 'b', type: 'blocks' },
      ];
      engine.load(nodes, edges);
      expect(engine.wouldCreateCycle('b', 'a')).toBe(true);
    });

    it('allows non-cycle edge', () => {
      const nodes: TaskNode[] = [
        { id: 'a', status: 'open' },
        { id: 'b', status: 'open' },
        { id: 'c', status: 'open' },
      ];
      const edges: TaskEdge[] = [
        { from: 'b', to: 'a', type: 'blocks' },
      ];
      engine.load(nodes, edges);
      expect(engine.wouldCreateCycle('c', 'b')).toBe(false);
    });
  });

  describe('blocked cache', () => {
    it('identifies directly blocked tasks', () => {
      const nodes: TaskNode[] = [
        { id: 'a', status: 'open' },
        { id: 'b', status: 'open' },
      ];
      const edges: TaskEdge[] = [
        { from: 'b', to: 'a', type: 'blocks' },
      ];
      engine.load(nodes, edges);
      expect(engine.isBlocked('b')).toBe(true);
      expect(engine.isBlocked('a')).toBe(false);
    });

    it('identifies transitively blocked tasks', () => {
      const nodes: TaskNode[] = [
        { id: 'a', status: 'open' },
        { id: 'b', status: 'open' },
        { id: 'c', status: 'open' },
      ];
      const edges: TaskEdge[] = [
        { from: 'b', to: 'a', type: 'blocks' },
        { from: 'c', to: 'b', type: 'blocks' },
      ];
      engine.load(nodes, edges);
      expect(engine.isBlocked('c')).toBe(true);
      expect(engine.isBlocked('b')).toBe(true);
      expect(engine.isBlocked('a')).toBe(false);
    });

    it('unblocks when dependency is closed', () => {
      const nodes: TaskNode[] = [
        { id: 'a', status: 'open' },
        { id: 'b', status: 'open' },
      ];
      const edges: TaskEdge[] = [
        { from: 'b', to: 'a', type: 'blocks' },
      ];
      engine.load(nodes, edges);
      expect(engine.isBlocked('b')).toBe(true);
      engine.closeTask('a');
      expect(engine.isBlocked('b')).toBe(false);
    });
  });

  describe('ready tasks', () => {
    it('returns unblocked open tasks', () => {
      const nodes: TaskNode[] = [
        { id: 'a', status: 'open' },
        { id: 'b', status: 'open' },
        { id: 'c', status: 'in_progress' },
      ];
      const edges: TaskEdge[] = [
        { from: 'b', to: 'a', type: 'blocks' },
      ];
      engine.load(nodes, edges);
      expect(engine.getReadyTasks()).toEqual(['a']);
    });

    it('returns empty when all blocked', () => {
      const nodes: TaskNode[] = [
        { id: 'a', status: 'open' },
        { id: 'b', status: 'open' },
      ];
      const edges: TaskEdge[] = [
        { from: 'a', to: 'b', type: 'blocks' },
        { from: 'b', to: 'a', type: 'blocks' },
      ];
      engine.load(nodes, edges);
      expect(engine.getReadyTasks()).toEqual([]);
    });
  });

  describe('addEdge', () => {
    it('rejects cycle-creating edge', () => {
      engine.load(
        [{ id: 'a', status: 'open' }, { id: 'b', status: 'open' }],
        [{ from: 'a', to: 'b', type: 'blocks' }],
      );
      const result = engine.addEdge({ from: 'b', to: 'a', type: 'blocks' });
      expect(result.ok).toBe(false);
      expect(result.error).toContain('cycle');
    });

    it('accepts valid edge', () => {
      engine.load(
        [{ id: 'a', status: 'open' }, { id: 'b', status: 'open' }],
        [],
      );
      const result = engine.addEdge({ from: 'b', to: 'a', type: 'blocks' });
      expect(result.ok).toBe(true);
    });
  });

  describe('stats', () => {
    it('reports graph statistics', () => {
      engine.load(
        [
          { id: 'a', status: 'open' },
          { id: 'b', status: 'open' },
          { id: 'c', status: 'closed' },
        ],
        [{ from: 'b', to: 'a', type: 'blocks' }],
      );
      const stats = engine.getStats();
      expect(stats.nodes).toBe(3);
      expect(stats.edges).toBe(1);
      expect(stats.blocked).toBe(1);
      expect(stats.ready).toBe(1); // only 'a' is ready
      expect(stats.cycles).toBe(0);
    });
  });
});

import { describe, it, expect } from 'vitest';
import { TaskStateManager } from '../../extension/src/tasks/taskStateManager.js';

describe('TaskStateManager', () => {
  const mgr = new TaskStateManager();

  describe('task transitions', () => {
    it('allows open → in_progress', () => {
      expect(mgr.isValidTransition('task', 'open', 'in_progress')).toBe(true);
    });

    it('allows in_progress → done_by_worker', () => {
      expect(mgr.isValidTransition('task', 'in_progress', 'done_by_worker')).toBe(true);
    });

    it('allows done_by_worker → verified', () => {
      expect(mgr.isValidTransition('task', 'done_by_worker', 'verified')).toBe(true);
    });

    it('allows verified → closed', () => {
      expect(mgr.isValidTransition('task', 'verified', 'closed')).toBe(true);
    });

    it('blocks open → closed', () => {
      expect(mgr.isValidTransition('task', 'open', 'closed')).toBe(false);
    });

    it('blocks closed → open', () => {
      expect(mgr.isValidTransition('task', 'closed', 'open')).toBe(false);
    });
  });

  describe('plan/epic transitions', () => {
    it('allows open → ready_to_close', () => {
      expect(mgr.isValidTransition('plan', 'open', 'ready_to_close')).toBe(true);
      expect(mgr.isValidTransition('epic', 'open', 'ready_to_close')).toBe(true);
    });

    it('allows ready_to_close → closed', () => {
      expect(mgr.isValidTransition('plan', 'ready_to_close', 'closed')).toBe(true);
    });

    it('blocks open → closed for plan', () => {
      expect(mgr.isValidTransition('plan', 'open', 'closed')).toBe(false);
    });
  });

  describe('role-based access', () => {
    it('allows worker to claim task', () => {
      const result = mgr.canActorTransition('worker', 'task', 'open', 'in_progress');
      expect(result.allowed).toBe(true);
    });

    it('allows worker to report done', () => {
      const result = mgr.canActorTransition('worker', 'task', 'in_progress', 'done_by_worker');
      expect(result.allowed).toBe(true);
    });

    it('blocks worker from closing task', () => {
      const result = mgr.canActorTransition('worker', 'task', 'verified', 'closed');
      expect(result.allowed).toBe(false);
    });

    it('blocks worker from modifying plan state', () => {
      const result = mgr.canActorTransition('worker', 'plan', 'open', 'ready_to_close');
      expect(result.allowed).toBe(false);
    });

    it('allows leader full access to task transitions', () => {
      expect(mgr.canActorTransition('leader', 'task', 'done_by_worker', 'verified').allowed).toBe(true);
      expect(mgr.canActorTransition('leader', 'task', 'verified', 'closed').allowed).toBe(true);
    });

    it('allows leader to manage plan state', () => {
      expect(mgr.canActorTransition('leader', 'plan', 'open', 'ready_to_close').allowed).toBe(true);
    });
  });

  describe('getValidNextStates', () => {
    it('returns valid next states for task', () => {
      expect(mgr.getValidNextStates('task', 'open')).toEqual(['in_progress']);
      expect(mgr.getValidNextStates('task', 'in_progress')).toEqual(['done_by_worker', 'open']);
    });

    it('returns empty for closed state', () => {
      expect(mgr.getValidNextStates('task', 'closed')).toEqual([]);
    });
  });
});

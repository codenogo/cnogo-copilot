import { describe, it, expect, beforeEach } from 'vitest';
import { WorkflowStateMachine } from '../../extension/src/orchestrator/workflowStateMachine.js';

// Mock ArtifactManager
class MockArtifactManager {
  private artifacts: Map<string, unknown> = new Map();

  setArtifact(type: string, data: unknown, planNumber?: number): void {
    this.artifacts.set(this.key(type, planNumber), data);
  }

  private key(type: string, planNumber?: number): string {
    return `${type}:${planNumber ?? 'default'}`;
  }

  async exists(_feature: string, type: string, planNumber?: number): Promise<boolean> {
    return this.artifacts.has(this.key(type, planNumber));
  }

  async read(_feature: string, type: string, planNumber?: number): Promise<unknown> {
    return this.artifacts.get(this.key(type, planNumber)) ?? null;
  }

  getArtifactPath(): string { return ''; }
  getArtifactDir(): string { return ''; }
  async write(): Promise<{ ok: boolean }> { return { ok: true }; }
  async validate(): Promise<{ valid: boolean }> { return { valid: true }; }
  async render(): Promise<string | null> { return null; }
  async listArtifacts(): Promise<Array<{ type: string; path: string; valid: boolean }>> { return []; }
}

describe('WorkflowStateMachine', () => {
  let fsm: WorkflowStateMachine;
  let artifacts: MockArtifactManager;

  beforeEach(() => {
    artifacts = new MockArtifactManager();
    fsm = new WorkflowStateMachine(artifacts as any);
  });

  it('starts in idle phase', () => {
    expect(fsm.getPhase()).toBe('idle');
    expect(fsm.getFeature()).toBeNull();
  });

  it('transitions idle → discuss', async () => {
    const result = await fsm.transition('discuss', 'test-feature');
    expect(result.ok).toBe(true);
    expect(fsm.getPhase()).toBe('discuss');
    expect(fsm.getFeature()).toBe('test-feature');
  });

  it('blocks discuss → plan without CONTEXT artifact', async () => {
    await fsm.transition('discuss', 'test-feature');
    const result = await fsm.transition('plan');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('CONTEXT');
  });

  it('allows discuss → plan with CONTEXT artifact', async () => {
    await fsm.transition('discuss', 'test-feature');
    artifacts.setArtifact('CONTEXT', { schemaVersion: 2, feature: 'test', status: 'discussed' });
    const result = await fsm.transition('plan');
    expect(result.ok).toBe(true);
    expect(fsm.getPhase()).toBe('plan');
  });

  it('blocks plan → implement without PLAN artifact', async () => {
    await fsm.transition('discuss', 'test-feature');
    artifacts.setArtifact('CONTEXT', { schemaVersion: 2 });
    await fsm.transition('plan');
    const result = await fsm.transition('implement');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('PLAN');
  });

  it('allows plan → implement with PLAN artifact', async () => {
    await fsm.transition('discuss', 'test-feature');
    artifacts.setArtifact('CONTEXT', { schemaVersion: 2 });
    await fsm.transition('plan');
    artifacts.setArtifact('PLAN', { schemaVersion: 2, tasks: [] });
    const result = await fsm.transition('implement');
    expect(result.ok).toBe(true);
    expect(fsm.getPhase()).toBe('implement');
  });

  it('blocks invalid transitions', async () => {
    const result = await fsm.transition('review', 'test-feature');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('Invalid transition');
  });

  it('allows quick path: idle → implement', async () => {
    const result = await fsm.transition('implement', 'quick-task');
    expect(result.ok).toBe(true);
    expect(fsm.getPhase()).toBe('implement');
  });

  it('transitions ship → idle and clears feature', async () => {
    // Force to review state for testing
    fsm.forceSet('review', 'test-feature');
    artifacts.setArtifact('REVIEW', { decision: 'pass' });
    await fsm.transition('ship');
    expect(fsm.getPhase()).toBe('ship');
    await fsm.transition('idle');
    expect(fsm.getPhase()).toBe('idle');
    expect(fsm.getFeature()).toBeNull();
  });

  it('provides valid transitions from current phase', () => {
    expect(fsm.getValidTransitions()).toContain('discuss');
    expect(fsm.getValidTransitions()).toContain('implement'); // quick path
  });

  it('suggests next command based on phase', () => {
    expect(fsm.getSuggestedNextCommand()).toBe('/discuss');
    fsm.forceSet('plan', 'feat');
    expect(fsm.getSuggestedNextCommand()).toBe('/implement');
    fsm.forceSet('review', 'feat');
    expect(fsm.getSuggestedNextCommand()).toBe('/ship');
  });

  it('fires transition listeners', async () => {
    const transitions: string[] = [];
    fsm.onTransition((from, to, feature) => {
      transitions.push(`${from}->${to}:${feature}`);
    });
    await fsm.transition('discuss', 'feat');
    expect(transitions).toEqual(['idle->discuss:feat']);
  });

  it('supports plan-aware guards for implement → verify', async () => {
    fsm.forceSet('implement', 'feat');
    artifacts.setArtifact('SUMMARY', { status: 'completed' }, 2);

    const result = await fsm.transition('verify', undefined, { guardPlanNumber: 2 });
    expect(result.ok).toBe(true);
    expect(fsm.getPhase()).toBe('verify');
  });

  it('resets to idle', () => {
    fsm.forceSet('implement', 'feat');
    fsm.reset();
    expect(fsm.getPhase()).toBe('idle');
    expect(fsm.getFeature()).toBeNull();
  });
});

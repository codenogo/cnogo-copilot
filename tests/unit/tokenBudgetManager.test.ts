import { describe, it, expect, beforeEach } from 'vitest';
import { TokenBudgetManager } from '../../extension/src/budget/tokenBudgetManager.js';

// Mock config loader
class MockConfigLoader {
  getConfig() {
    return {
      performance: {
        tokenBudgets: {
          enabled: true,
          contextWordMax: 1300,
          planWordMax: 1200,
          summaryWordMax: 900,
          reviewWordMax: 1400,
          commandWordMax: 400,
          researchWordMax: 2200,
          brainstormWordMax: 1400,
        },
      },
    };
  }
}

describe('TokenBudgetManager', () => {
  let mgr: TokenBudgetManager;

  beforeEach(() => {
    mgr = new TokenBudgetManager(new MockConfigLoader() as any);
  });

  describe('budget checks', () => {
    it('passes when under budget', () => {
      const content = 'word '.repeat(100);
      const result = mgr.checkBudget('PLAN', content);
      expect(result.withinBudget).toBe(true);
      expect(result.wordCount).toBeLessThan(result.limit);
    });

    it('fails when over budget', () => {
      const content = 'word '.repeat(1500);
      const result = mgr.checkBudget('PLAN', content);
      expect(result.withinBudget).toBe(false);
      expect(result.overage).toBeGreaterThan(0);
    });

    it('returns correct limits per type', () => {
      expect(mgr.getLimit('CONTEXT')).toBe(1300);
      expect(mgr.getLimit('PLAN')).toBe(1200);
      expect(mgr.getLimit('SUMMARY')).toBe(900);
      expect(mgr.getLimit('REVIEW')).toBe(1400);
      expect(mgr.getLimit('command')).toBe(400);
    });
  });

  describe('cost tracking', () => {
    it('logs and summarizes costs', () => {
      mgr.logCost('sonnet', 1000, 500);
      mgr.logCost('opus', 2000, 1000);

      const summary = mgr.getCostSummary();
      expect(summary.totalInputTokens).toBe(3000);
      expect(summary.totalOutputTokens).toBe(1500);
      expect(summary.totalCost).toBeGreaterThan(0);
      expect(summary.byModel['sonnet']).toBeDefined();
      expect(summary.byModel['opus']).toBeDefined();
      expect(summary.byModel['sonnet'].calls).toBe(1);
      expect(summary.byModel['opus'].calls).toBe(1);
    });

    it('resets costs', () => {
      mgr.logCost('sonnet', 1000, 500);
      mgr.resetCosts();
      const summary = mgr.getCostSummary();
      expect(summary.totalCost).toBe(0);
      expect(summary.totalInputTokens).toBe(0);
    });
  });
});

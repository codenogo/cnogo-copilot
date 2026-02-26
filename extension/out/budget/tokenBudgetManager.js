"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TokenBudgetManager = void 0;
/**
 * Token Budget Manager — enforces per-artifact word limits and tracks costs.
 *
 * Reads limits from WORKFLOW.json tokenBudgets config.
 * Provides budget checks before artifact creation and cost tracking.
 */
class TokenBudgetManager {
    configLoader;
    costLog = [];
    // Model pricing (per 1M tokens)
    static PRICING = {
        'opus': { input: 15.0, output: 75.0 },
        'sonnet': { input: 3.0, output: 15.0 },
        'haiku': { input: 0.25, output: 1.25 },
        'gpt-4o': { input: 2.5, output: 10.0 },
        'o4-mini': { input: 1.1, output: 4.4 },
    };
    constructor(configLoader) {
        this.configLoader = configLoader;
    }
    /**
     * Get the word limit for an artifact type.
     */
    getLimit(type) {
        const config = this.configLoader.getConfig();
        const budgets = config?.performance?.tokenBudgets;
        const limitMap = {
            CONTEXT: budgets?.contextWordMax ?? 1300,
            PLAN: budgets?.planWordMax ?? 1200,
            SUMMARY: budgets?.summaryWordMax ?? 900,
            REVIEW: budgets?.reviewWordMax ?? 1400,
            VERIFY: 600,
            command: budgets?.commandWordMax ?? 400,
            research: budgets?.researchWordMax ?? 2200,
            brainstorm: budgets?.brainstormWordMax ?? 1400,
        };
        return limitMap[type] ?? 1000;
    }
    /**
     * Check if content is within budget for an artifact type.
     */
    checkBudget(type, content) {
        const wordCount = this.countWords(content);
        const limit = this.getLimit(type);
        const withinBudget = wordCount <= limit;
        return {
            withinBudget,
            wordCount,
            limit,
            overage: withinBudget ? undefined : wordCount - limit,
        };
    }
    /**
     * Check budget for a JSON artifact.
     */
    checkArtifactBudget(type, data) {
        const json = JSON.stringify(data, null, 2);
        return this.checkBudget(type, json);
    }
    /**
     * Count words in a string.
     */
    countWords(text) {
        return text.split(/\s+/).filter((w) => w.length > 0).length;
    }
    /**
     * Log a cost entry for token usage.
     */
    logCost(model, inputTokens, outputTokens) {
        const pricing = TokenBudgetManager.PRICING[model] ?? { input: 3.0, output: 15.0 };
        const cost = (inputTokens * pricing.input + outputTokens * pricing.output) / 1_000_000;
        this.costLog.push({
            model,
            inputTokens,
            outputTokens,
            cost,
            timestamp: new Date().toISOString(),
        });
    }
    /**
     * Get total cost summary.
     */
    getCostSummary() {
        const byModel = {};
        let totalCost = 0;
        let totalInputTokens = 0;
        let totalOutputTokens = 0;
        for (const entry of this.costLog) {
            totalCost += entry.cost;
            totalInputTokens += entry.inputTokens;
            totalOutputTokens += entry.outputTokens;
            if (!byModel[entry.model]) {
                byModel[entry.model] = { inputTokens: 0, outputTokens: 0, cost: 0, calls: 0 };
            }
            byModel[entry.model].inputTokens += entry.inputTokens;
            byModel[entry.model].outputTokens += entry.outputTokens;
            byModel[entry.model].cost += entry.cost;
            byModel[entry.model].calls += 1;
        }
        return { totalCost, totalInputTokens, totalOutputTokens, byModel };
    }
    /**
     * Reset cost tracking.
     */
    resetCosts() {
        this.costLog = [];
    }
}
exports.TokenBudgetManager = TokenBudgetManager;
//# sourceMappingURL=tokenBudgetManager.js.map
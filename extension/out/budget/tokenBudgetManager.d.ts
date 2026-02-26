import { WorkflowConfigLoader } from '../config/workflowConfigLoader.js';
import { ArtifactType } from '../types/index.js';
interface BudgetCheck {
    withinBudget: boolean;
    wordCount: number;
    limit: number;
    overage?: number;
}
/**
 * Token Budget Manager — enforces per-artifact word limits and tracks costs.
 *
 * Reads limits from WORKFLOW.json tokenBudgets config.
 * Provides budget checks before artifact creation and cost tracking.
 */
export declare class TokenBudgetManager {
    private readonly configLoader;
    private costLog;
    private static readonly PRICING;
    constructor(configLoader: WorkflowConfigLoader);
    /**
     * Get the word limit for an artifact type.
     */
    getLimit(type: ArtifactType | 'command' | 'research' | 'brainstorm'): number;
    /**
     * Check if content is within budget for an artifact type.
     */
    checkBudget(type: ArtifactType | 'command' | 'research' | 'brainstorm', content: string): BudgetCheck;
    /**
     * Check budget for a JSON artifact.
     */
    checkArtifactBudget(type: ArtifactType, data: unknown): BudgetCheck;
    /**
     * Count words in a string.
     */
    private countWords;
    /**
     * Log a cost entry for token usage.
     */
    logCost(model: string, inputTokens: number, outputTokens: number): void;
    /**
     * Get total cost summary.
     */
    getCostSummary(): {
        totalCost: number;
        totalInputTokens: number;
        totalOutputTokens: number;
        byModel: Record<string, {
            inputTokens: number;
            outputTokens: number;
            cost: number;
            calls: number;
        }>;
    };
    /**
     * Reset cost tracking.
     */
    resetCosts(): void;
}
export {};

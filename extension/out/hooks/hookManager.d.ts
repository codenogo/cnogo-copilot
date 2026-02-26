import { WorkflowConfigLoader } from '../config/workflowConfigLoader.js';
interface HookResult {
    allowed: boolean;
    reason?: string;
    warnings?: string[];
}
/**
 * Hook system for security gates and telemetry.
 *
 * Hooks:
 * - Dangerous command blocker: blocks rm -rf /, sudo, chmod 777, force push
 * - Secret scanner: scans staged files for API keys, tokens, credentials
 * - Token telemetry: logs usage for optimization discovery
 */
export declare class HookManager {
    private readonly configLoader;
    private tokenLog;
    constructor(configLoader: WorkflowConfigLoader);
    /**
     * Check if a terminal command is allowed.
     */
    checkCommand(command: string): Promise<HookResult>;
    /**
     * Scan files for secrets before git commit.
     */
    scanSecrets(files: string[]): Promise<HookResult>;
    /**
     * Log token usage for telemetry.
     */
    logTokenUsage(tool: string, input: number, output: number): void;
    /**
     * Get token usage summary.
     */
    getTokenSummary(): {
        totalInput: number;
        totalOutput: number;
        byTool: Record<string, {
            input: number;
            output: number;
        }>;
    };
    /**
     * Clear telemetry log.
     */
    clearTelemetry(): void;
}
export {};

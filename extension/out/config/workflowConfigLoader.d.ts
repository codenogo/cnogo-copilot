import type { WorkflowConfig } from '../types/index.js';
/**
 * Loads and merges workflow configuration from WORKFLOW.json (project policy)
 * and VS Code settings.json (user preferences). VS Code settings take precedence.
 */
export declare class WorkflowConfigLoader {
    private config;
    /**
     * Load configuration from WORKFLOW.json in the workspace.
     */
    load(): Promise<WorkflowConfig>;
    /**
     * Get the current config (cached). Call load() first.
     */
    getConfig(): WorkflowConfig;
    /**
     * Get VS Code setting overrides.
     */
    private getVSCodeOverrides;
    /**
     * Default configuration values.
     */
    private getDefaults;
    /**
     * Deep merge objects. Later sources override earlier ones.
     * Undefined values in later sources are skipped.
     */
    private merge;
}

import * as vscode from 'vscode';
import * as path from 'path';
import type { WorkflowConfig, DeepPartial } from '../types/index.js';

/**
 * Loads and merges workflow configuration from WORKFLOW.json (project policy)
 * and VS Code settings.json (user preferences). VS Code settings take precedence.
 */
export class WorkflowConfigLoader {
  private config: WorkflowConfig | null = null;

  /**
   * Load configuration from WORKFLOW.json in the workspace.
   */
  async load(): Promise<WorkflowConfig> {
    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!workspaceRoot) {
      this.config = this.getDefaults();
      return this.config;
    }

    const configPath = path.join(workspaceRoot, 'docs', 'planning', 'WORKFLOW.json');
    const uri = vscode.Uri.file(configPath);

    let fileConfig: DeepPartial<WorkflowConfig> = {};
    try {
      const data = await vscode.workspace.fs.readFile(uri);
      fileConfig = JSON.parse(Buffer.from(data).toString('utf-8')) as DeepPartial<WorkflowConfig>;
    } catch {
      // File not found or invalid, use defaults
    }

    // Merge: defaults < WORKFLOW.json < VS Code settings
    this.config = this.merge(this.getDefaults(), fileConfig, this.getVSCodeOverrides());
    return this.config;
  }

  /**
   * Get the current config (cached). Call load() first.
   */
  getConfig(): WorkflowConfig {
    if (!this.config) {
      this.config = this.merge(this.getDefaults(), {}, this.getVSCodeOverrides());
    }
    return this.config;
  }

  /**
   * Get VS Code setting overrides.
   */
  private getVSCodeOverrides(): DeepPartial<WorkflowConfig> {
    const cfg = vscode.workspace.getConfiguration('cnogo');
    return {
      enforcement: {
        tddMode: cfg.get('tddMode'),
      },
      agentTeams: {
        enabled: cfg.get('agentTeams.enabled'),
        maxParallelWorkers: cfg.get('agentTeams.maxParallelWorkers'),
      },
      performance: {
        tokenBudgets: {
          planWordMax: cfg.get('tokenBudgets.planWordMax'),
          contextWordMax: cfg.get('tokenBudgets.contextWordMax'),
          reviewWordMax: cfg.get('tokenBudgets.reviewWordMax'),
          summaryWordMax: cfg.get('tokenBudgets.summaryWordMax'),
        },
      },
      review: {
        minScore: cfg.get('review.minScore'),
      },
      maxTasksPerPlan: cfg.get('maxTasksPerPlan'),
    };
  }

  /**
   * Default configuration values.
   */
  private getDefaults(): WorkflowConfig {
    return {
      version: 1,
      repoShape: 'auto',
      performance: {
        postEditFormat: 'auto',
        outputCompaction: { enabled: true, maxLines: 120, failTailLines: 80, passLines: 30, dedupe: true },
        outputRecovery: { enabled: true, mode: 'failures' },
        tokenTelemetry: { enabled: true },
        bootstrapContext: { enabled: true, rootClaudeWordMax: 500, workflowClaudeWordMax: 450, commandSetWordMax: 7000 },
        tokenBudgets: {
          enabled: true,
          commandWordMax: 400,
          commandsTotalWordMax: 8000,
          contextWordMax: 1300,
          planWordMax: 1200,
          summaryWordMax: 900,
          reviewWordMax: 1400,
          researchWordMax: 2200,
          brainstormWordMax: 1400,
        },
      },
      research: { mode: 'auto', minSources: 3 },
      enforcement: {
        tddMode: 'error',
        verificationBeforeCompletion: 'error',
        taskOwnership: 'error',
        twoStageReview: 'error',
        monorepoVerifyScope: 'warn',
        operatingPrinciples: 'warn',
      },
      freshness: {
        enabled: true,
        contextMaxAgeDays: 30,
        planMaxAgeDaysWithoutSummary: 14,
        summaryMaxAgeDaysWithoutReview: 7,
      },
      invariants: {
        enabled: true,
        scanScope: 'changed',
        maxFileLines: 800,
        maxFileLinesExceptions: [],
        maxLineLength: 140,
        todoRequiresTicket: true,
      },
      agentTeams: {
        enabled: true,
        delegateMode: true,
        staleIndicatorMinutes: 10,
        maxTakeoversPerTask: 2,
        worktreeMode: 'always',
        maxParallelWorkers: 3,
        defaultCompositions: {
          review: ['code-reviewer', 'security-scanner', 'perf-analyzer'],
          fullstack: ['test-writer', 'debugger', 'docs-writer', 'refactorer'],
          debug: ['debugger', 'debugger', 'debugger'],
        },
      },
      review: { minScore: 8 },
      maxTasksPerPlan: 3,
    };
  }

  /**
   * Deep merge objects. Later sources override earlier ones.
   * Undefined values in later sources are skipped.
   */
  private merge(...sources: DeepPartial<WorkflowConfig>[]): WorkflowConfig {
    const result: DeepPartial<WorkflowConfig> = {};
    for (const source of sources) {
      for (const [key, value] of Object.entries(source) as Array<[keyof WorkflowConfig, unknown]>) {
        if (value === undefined || value === null) continue;
        const existing = result[key];
        if (typeof value === 'object' && !Array.isArray(value) && typeof existing === 'object' && !Array.isArray(existing) && existing !== null) {
          (result as Record<string, unknown>)[key] = this.merge(existing as DeepPartial<WorkflowConfig>, value as DeepPartial<WorkflowConfig>);
        } else {
          (result as Record<string, unknown>)[key] = value;
        }
      }
    }
    const required: Array<keyof WorkflowConfig> = ['version', 'repoShape', 'performance', 'enforcement', 'agentTeams', 'review'];
    for (const key of required) {
      if (result[key] === undefined) {
        throw new Error(`WorkflowConfig merge result is missing required field: ${key}`);
      }
    }
    return result as unknown as WorkflowConfig;
  }
}

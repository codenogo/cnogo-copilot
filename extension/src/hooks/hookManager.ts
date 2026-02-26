import * as vscode from 'vscode';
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
export class HookManager {
  private readonly configLoader: WorkflowConfigLoader;
  private tokenLog: Array<{ tool: string; input: number; output: number; timestamp: string }> = [];

  constructor(configLoader: WorkflowConfigLoader) {
    this.configLoader = configLoader;
  }

  /**
   * Check if a terminal command is allowed.
   */
  async checkCommand(command: string): Promise<HookResult> {
    const config = this.configLoader.getConfig();
    const enabled = vscode.workspace.getConfiguration('cnogo').get('hooks.dangerousCommandBlocking', true);
    if (!enabled) return { allowed: true };

    const patterns: Array<{ pattern: RegExp; reason: string }> = [
      { pattern: /\brm\s+(-rf?|--recursive)\s+\/(?!\w)/i, reason: 'Recursive delete at filesystem root' },
      { pattern: /\bsudo\b/i, reason: 'Elevated privileges (sudo)' },
      { pattern: /\bchmod\s+777\b/i, reason: 'World-writable permissions (chmod 777)' },
      { pattern: /\bgit\s+push\s+.*--force\b/i, reason: 'Force push' },
      { pattern: /\bgit\s+push\s+.*-f\b/i, reason: 'Force push (-f)' },
      { pattern: /\bgit\s+reset\s+--hard\b/i, reason: 'Hard reset (destructive)' },
      { pattern: /\bgit\s+clean\s+-f/i, reason: 'Git clean (destructive)' },
      { pattern: /\b(mkfs|dd\s+if=)\b/i, reason: 'Destructive disk operation' },
      { pattern: /\bcurl\b.*\|\s*(sh|bash)\b/i, reason: 'Remote code execution (pipe to shell)' },
      { pattern: /\bwget\b.*\|\s*(sh|bash)\b/i, reason: 'Remote code execution (pipe to shell)' },
      { pattern: /\b>\s*\/dev\/sd[a-z]/i, reason: 'Direct write to block device' },
      { pattern: /\b:>\s*\//i, reason: 'Truncation of system file' },
    ];

    const warnings: string[] = [];
    for (const { pattern, reason } of patterns) {
      if (pattern.test(command)) {
        return { allowed: false, reason: `Dangerous command blocked: ${reason}` };
      }
    }

    // Warn on potentially risky but not blocked commands
    const riskPatterns: Array<{ pattern: RegExp; warning: string }> = [
      { pattern: /\bgit\s+rebase\b/i, warning: 'Rebase can rewrite history' },
      { pattern: /\bnpm\s+publish\b/i, warning: 'Publishing to npm registry' },
      { pattern: /\bdocker\s+rm\b/i, warning: 'Removing Docker containers' },
    ];

    for (const { pattern, warning } of riskPatterns) {
      if (pattern.test(command)) {
        warnings.push(warning);
      }
    }

    return { allowed: true, warnings: warnings.length > 0 ? warnings : undefined };
  }

  /**
   * Scan files for secrets before git commit.
   */
  async scanSecrets(files: string[]): Promise<HookResult> {
    const enabled = vscode.workspace.getConfiguration('cnogo').get('hooks.secretScanning', true);
    if (!enabled) return { allowed: true };

    const secretPatterns: Array<{ pattern: RegExp; name: string }> = [
      { pattern: /AKIA[0-9A-Z]{16}/g, name: 'AWS Access Key' },
      { pattern: /(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{36,}/g, name: 'GitHub Token' },
      { pattern: /sk_live_[a-zA-Z0-9]{24,}/g, name: 'Stripe Secret Key' },
      { pattern: /sk-[a-zA-Z0-9]{48,}/g, name: 'OpenAI API Key' },
      { pattern: /(?:password|passwd|pwd)\s*[:=]\s*['"][^'"]{8,}['"]/gi, name: 'Hardcoded Password' },
      { pattern: /-----BEGIN (?:RSA |EC |DSA )?PRIVATE KEY-----/g, name: 'Private Key' },
      { pattern: /(?:api[_-]?key|apikey)\s*[:=]\s*['"][a-zA-Z0-9]{20,}['"]/gi, name: 'API Key' },
      { pattern: /(?:secret|token)\s*[:=]\s*['"][a-zA-Z0-9]{20,}['"]/gi, name: 'Secret/Token' },
    ];

    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!workspaceRoot) return { allowed: true };

    const findings: string[] = [];

    for (const file of files) {
      // Skip binary and common non-code files
      if (/\.(png|jpg|gif|svg|ico|woff|ttf|eot|pdf|zip|gz|tar|lock)$/i.test(file)) continue;

      const fullPath = file.startsWith('/') ? file : `${workspaceRoot}/${file}`;
      try {
        const uri = vscode.Uri.file(fullPath);
        const data = await vscode.workspace.fs.readFile(uri);
        const content = Buffer.from(data).toString('utf-8');

        for (const { pattern, name } of secretPatterns) {
          pattern.lastIndex = 0;
          if (pattern.test(content)) {
            findings.push(`${file}: ${name} detected`);
          }
        }
      } catch {
        // File not readable, skip
      }
    }

    if (findings.length > 0) {
      return {
        allowed: false,
        reason: `Secrets detected in staged files:\n${findings.join('\n')}`,
      };
    }

    return { allowed: true };
  }

  /**
   * Log token usage for telemetry.
   */
  logTokenUsage(tool: string, input: number, output: number): void {
    this.tokenLog.push({
      tool,
      input,
      output,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Get token usage summary.
   */
  getTokenSummary(): { totalInput: number; totalOutput: number; byTool: Record<string, { input: number; output: number }> } {
    const byTool: Record<string, { input: number; output: number }> = {};
    let totalInput = 0;
    let totalOutput = 0;

    for (const entry of this.tokenLog) {
      totalInput += entry.input;
      totalOutput += entry.output;
      if (!byTool[entry.tool]) {
        byTool[entry.tool] = { input: 0, output: 0 };
      }
      byTool[entry.tool].input += entry.input;
      byTool[entry.tool].output += entry.output;
    }

    return { totalInput, totalOutput, byTool };
  }

  /**
   * Clear telemetry log.
   */
  clearTelemetry(): void {
    this.tokenLog = [];
  }
}

import * as vscode from 'vscode';
import { spawn } from 'node:child_process';

interface TerminalInput {
  command: string;
  cwd?: string;
  timeout?: number;
}

export class TerminalTool implements vscode.LanguageModelTool<TerminalInput> {
  readonly name = 'cnogo_terminal';

  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<TerminalInput>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const { command, cwd, timeout = 60_000 } = options.input;

    // Security check — block dangerous commands
    const blocked = this.isDangerous(command);
    if (blocked) {
      return new vscode.LanguageModelToolResult([
        new vscode.LanguageModelTextPart(`BLOCKED: ${blocked}`),
      ]);
    }

    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const workingDir = cwd ?? workspaceRoot ?? process.cwd();

    try {
      const { stdout, stderr, exitCode } = await this.executeCommand(command, workingDir, timeout);
      const output = [
        `$ ${command}`,
        `Exit code: ${exitCode}`,
      ];
      if (stdout.trim()) output.push(`stdout:\n${stdout.trim()}`);
      if (stderr.trim()) output.push(`stderr:\n${stderr.trim()}`);

      return new vscode.LanguageModelToolResult([
        new vscode.LanguageModelTextPart(output.join('\n')),
      ]);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return new vscode.LanguageModelToolResult([
        new vscode.LanguageModelTextPart(`Error executing command: ${message}`),
      ]);
    }
  }

  private isDangerous(command: string): string | null {
    const patterns = [
      { pattern: /\brm\s+(-rf?|--recursive)\s+\/(?!\w)/i, reason: 'Recursive delete at root' },
      { pattern: /\bsudo\b/i, reason: 'Sudo command' },
      { pattern: /\bchmod\s+777\b/i, reason: 'Insecure permissions' },
      { pattern: /\bgit\s+push\s+.*--force\b/i, reason: 'Force push' },
      { pattern: /\bgit\s+reset\s+--hard\b/i, reason: 'Hard reset' },
      { pattern: /\b(?:mkfs|format)\b|\bdd\s+if=/i, reason: 'Destructive disk operation' },
      { pattern: /\bcurl\b.*\|\s*(sh|bash)\b/i, reason: 'Pipe to shell' },
      { pattern: /\beval\b/i, reason: 'Eval execution' },
      { pattern: /\bbase64\b.*\|\s*(sh|bash)\b/i, reason: 'Encoded pipe to shell' },
      { pattern: /\bwget\b.*\|\s*(sh|bash)\b/i, reason: 'Wget pipe to shell' },
      { pattern: /\benv\b.*\|\s*curl\b/i, reason: 'Environment variable exfiltration' },
      { pattern: /\bnohup\b/i, reason: 'Background process spawning' },
      { pattern: /\bexec\s+(\d+|<|>)/i, reason: 'File descriptor exec' },
      { pattern: /\$\([^)]*\bsh\b[^)]*\)|\$\([^)]*\bbash\b[^)]*\)/i, reason: 'Shell command substitution' },
      { pattern: /<\(|>\(/i, reason: 'Process substitution' },
    ];

    for (const { pattern, reason } of patterns) {
      if (pattern.test(command)) return reason;
    }
    return null;
  }

  private executeCommand(
    command: string,
    cwd: string,
    timeout: number,
  ): Promise<{ stdout: string; stderr: string; exitCode: number }> {
    return new Promise((resolve, reject) => {
      const proc = spawn('sh', ['-c', command], { cwd, stdio: ['pipe', 'pipe', 'pipe'] });

      let stdout = '';
      let stderr = '';

      proc.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString(); });
      proc.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });

      proc.on('close', (code: number | null) => {
        clearTimeout(timer);
        resolve({ stdout, stderr, exitCode: code ?? 1 });
      });

      proc.on('error', (err: Error) => reject(err));

      const timer = setTimeout(() => {
        proc.kill('SIGTERM');
        reject(new Error(`Command timed out after ${timeout}ms`));
      }, timeout);
    });
  }

  async prepareInvocation(
    options: vscode.LanguageModelToolInvocationPrepareOptions<TerminalInput>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.PreparedToolInvocation> {
    const dangerous = this.isDangerous(options.input.command);
    return {
      invocationMessage: dangerous
        ? `BLOCKED: ${options.input.command}`
        : `Running: ${options.input.command}`,
      confirmationMessages: dangerous
        ? { title: 'Dangerous Command', message: new vscode.MarkdownString(`**Blocked:** ${dangerous}\n\nCommand: \`${options.input.command}\``) }
        : undefined,
    };
  }
}

import * as vscode from 'vscode';
import * as path from 'node:path';
import { spawn } from 'node:child_process';
import { isDangerous } from './dangerousCommandCheck.js';

const MAX_OUTPUT = 1_048_576;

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
    const blocked = isDangerous(command);
    if (blocked) {
      return new vscode.LanguageModelToolResult([
        new vscode.LanguageModelTextPart(`BLOCKED: ${blocked}`),
      ]);
    }

    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const workingDir = cwd ?? workspaceRoot ?? process.cwd();

    if (workspaceRoot) {
      const resolvedCwd = path.resolve(workingDir);
      const resolvedRoot = path.resolve(workspaceRoot);
      if (!resolvedCwd.startsWith(resolvedRoot)) {
        return new vscode.LanguageModelToolResult([
          new vscode.LanguageModelTextPart('BLOCKED: Working directory is outside workspace root'),
        ]);
      }
    }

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

  private executeCommand(
    command: string,
    cwd: string,
    timeout: number,
  ): Promise<{ stdout: string; stderr: string; exitCode: number }> {
    return new Promise((resolve, reject) => {
      const proc = spawn('sh', ['-c', command], { cwd, stdio: ['pipe', 'pipe', 'pipe'] });

      let stdout = '';
      let stderr = '';

      proc.stdout.on('data', (chunk: Buffer) => {
        if (stdout.length + chunk.toString().length > MAX_OUTPUT) {
          proc.kill('SIGTERM');
          reject(new Error('Output exceeded 1MB limit'));
          return;
        }
        stdout += chunk.toString();
      });
      proc.stderr.on('data', (chunk: Buffer) => {
        if (stderr.length + chunk.toString().length > MAX_OUTPUT) {
          proc.kill('SIGTERM');
          reject(new Error('Output exceeded 1MB limit'));
          return;
        }
        stderr += chunk.toString();
      });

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
    const dangerous = isDangerous(options.input.command);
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

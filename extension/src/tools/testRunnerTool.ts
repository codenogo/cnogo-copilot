import * as vscode from 'vscode';
import { spawn } from 'node:child_process';
import * as path from 'node:path';

interface TestRunnerInput {
  pattern?: string;
  file?: string;
}

export class TestRunnerTool implements vscode.LanguageModelTool<TestRunnerInput> {
  readonly name = 'cnogo_runTests';

  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<TestRunnerInput>,
    token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    try {
      const { pattern, file } = options.input;
      const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      if (!workspaceRoot) {
        return new vscode.LanguageModelToolResult([
          new vscode.LanguageModelTextPart('Error: No workspace folder open'),
        ]);
      }

      const runner = await this.resolveRunner(workspaceRoot, pattern, file);
      if (!runner) {
        return new vscode.LanguageModelToolResult([
          new vscode.LanguageModelTextPart('No runnable test command found in the workspace.'),
        ]);
      }

      const result = await this.executeCommand(runner.command, runner.args, workspaceRoot, token, 300_000);
      const output = [
        `$ ${runner.command} ${runner.args.join(' ')}`.trim(),
        `Exit code: ${result.exitCode}`,
      ];
      if (result.cancelled) output.push('Run cancelled');
      if (result.timedOut) output.push('Run timed out after 300000ms');
      if (result.stdout.trim()) output.push(`stdout:\n${this.compactOutput(result.stdout.trim())}`);
      if (result.stderr.trim()) output.push(`stderr:\n${this.compactOutput(result.stderr.trim())}`);

      return new vscode.LanguageModelToolResult([
        new vscode.LanguageModelTextPart(output.join('\n')),
      ]);
    } catch (error) {
      return new vscode.LanguageModelToolResult([
        new vscode.LanguageModelTextPart(`Error running tests: ${(error as Error).message}`),
      ]);
    }
  }

  private async resolveRunner(
    workspaceRoot: string,
    pattern?: string,
    file?: string,
  ): Promise<{ command: string; args: string[] } | null> {
    if (await this.fileExists(workspaceRoot, 'package.json')) {
      try {
        const packageJson = await this.readJson(path.join(workspaceRoot, 'package.json'));
        const scripts = (packageJson as { scripts?: Record<string, string> }).scripts ?? {};
        if (scripts.test) {
          const manager = await this.detectPackageManager(workspaceRoot);
          const filters = this.nodeTestFilters(pattern, file);
          if (manager === 'pnpm') return { command: 'pnpm', args: ['test', ...(filters.length ? ['--', ...filters] : [])] };
          if (manager === 'yarn') return { command: 'yarn', args: ['test', ...(filters.length ? ['--', ...filters] : [])] };
          if (manager === 'bun') return { command: 'bun', args: ['test', ...filters] };
          return { command: 'npm', args: ['test', ...(filters.length ? ['--', ...filters] : [])] };
        }
      } catch {
        // Invalid package.json, skip to other runner detection.
      }
    }

    if (await this.fileExists(workspaceRoot, 'pytest.ini') || await this.fileExists(workspaceRoot, 'pyproject.toml')) {
      const args = ['-m', 'pytest'];
      if (file) args.push(file);
      if (pattern) args.push('-k', pattern);
      return { command: 'python3', args };
    }

    return null;
  }

  private async detectPackageManager(workspaceRoot: string): Promise<'npm' | 'pnpm' | 'yarn' | 'bun'> {
    if (await this.fileExists(workspaceRoot, 'pnpm-lock.yaml')) return 'pnpm';
    if (await this.fileExists(workspaceRoot, 'yarn.lock')) return 'yarn';
    if (await this.fileExists(workspaceRoot, 'bun.lockb')) return 'bun';
    return 'npm';
  }

  private nodeTestFilters(pattern?: string, file?: string): string[] {
    const filters: string[] = [];
    if (pattern) filters.push(pattern);
    if (file) filters.push(file);
    return filters;
  }

  private async executeCommand(
    command: string,
    args: string[],
    cwd: string,
    token: vscode.CancellationToken,
    timeoutMs: number,
  ): Promise<{ exitCode: number; stdout: string; stderr: string; timedOut: boolean; cancelled: boolean }> {
    return new Promise((resolve) => {
      const proc = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });

      let stdout = '';
      let stderr = '';
      let done = false;
      let timedOut = false;
      let cancelled = false;

      const finish = (exitCode: number): void => {
        if (done) return;
        done = true;
        clearTimeout(timeout);
        cancelDisposable.dispose();
        resolve({ exitCode, stdout, stderr, timedOut, cancelled });
      };

      proc.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      proc.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });

      proc.on('error', (err: Error) => {
        stderr += (stderr ? '\n' : '') + err.message;
        finish(1);
      });

      proc.on('close', (code: number | null) => {
        finish(code ?? 1);
      });

      const cancelDisposable = token.onCancellationRequested(() => {
        cancelled = true;
        proc.kill('SIGTERM');
      });

      const timeout = setTimeout(() => {
        timedOut = true;
        proc.kill('SIGTERM');
      }, timeoutMs);
    });
  }

  private compactOutput(text: string): string {
    const maxChars = 8_000;
    if (text.length <= maxChars) return text;
    return `${text.slice(0, maxChars)}\n...[truncated ${text.length - maxChars} chars]`;
  }

  private async fileExists(root: string, relativePath: string): Promise<boolean> {
    try {
      await vscode.workspace.fs.stat(vscode.Uri.file(path.join(root, relativePath)));
      return true;
    } catch {
      return false;
    }
  }

  private async readJson(absolutePath: string): Promise<unknown> {
    const data = await vscode.workspace.fs.readFile(vscode.Uri.file(absolutePath));
    return JSON.parse(Buffer.from(data).toString('utf-8'));
  }

  async prepareInvocation(
    options: vscode.LanguageModelToolInvocationPrepareOptions<TestRunnerInput>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.PreparedToolInvocation> {
    return {
      invocationMessage: `Running tests: ${options.input.pattern ?? options.input.file ?? 'all'}`,
    };
  }
}

import * as vscode from 'vscode';
import { spawnSync } from 'node:child_process';

interface GitInput {
  action: 'status' | 'diff' | 'log' | 'add' | 'commit' | 'branch' | 'checkout' | 'push';
  args?: string[];
  message?: string;
  files?: string[];
}

export class GitTool implements vscode.LanguageModelTool<GitInput> {
  readonly name = 'cnogo_git';

  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<GitInput>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const { action, args = [], message, files } = options.input;

    const dangerousReason = this.getDangerReason(action, args);
    if (dangerousReason) {
      return new vscode.LanguageModelToolResult([
        new vscode.LanguageModelTextPart(`BLOCKED: Dangerous git operation (${dangerousReason})`),
      ]);
    }

    if (files?.some((file) => file.trim().length === 0)) {
      return new vscode.LanguageModelToolResult([
        new vscode.LanguageModelTextPart('Error: Invalid file path in files argument'),
      ]);
    }

    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!workspaceRoot) {
      return new vscode.LanguageModelToolResult([
        new vscode.LanguageModelTextPart('Error: No workspace folder open'),
      ]);
    }

    let gitArgs: string[];
    switch (action) {
      case 'status':
        gitArgs = ['status', '--short'];
        break;
      case 'diff':
        gitArgs = ['diff', ...args];
        break;
      case 'log':
        gitArgs = ['log', '--oneline', '-20', ...args];
        break;
      case 'add':
        gitArgs = files?.length ? ['add', ...files] : ['add', '-A'];
        break;
      case 'commit':
        gitArgs = message ? ['commit', '-m', message] : ['commit'];
        break;
      case 'branch':
        gitArgs = ['branch', ...args];
        break;
      case 'checkout':
        gitArgs = ['checkout', ...args];
        break;
      case 'push':
        gitArgs = ['push', ...args];
        break;
      default:
        return new vscode.LanguageModelToolResult([
          new vscode.LanguageModelTextPart(`Unknown git action: ${action}`),
        ]);
    }

    const result = spawnSync('git', gitArgs, {
      cwd: workspaceRoot,
      encoding: 'utf-8',
      timeout: 30_000,
    });

    const fullCommand = `git ${gitArgs.join(' ')}`;
    const exitCode = result.status ?? (result.error ? 1 : 0);
    const lines = [`$ ${fullCommand}`, `Exit code: ${exitCode}`];
    if (result.stdout?.trim()) lines.push(`stdout:\n${result.stdout.trim()}`);
    if (result.stderr?.trim()) lines.push(`stderr:\n${result.stderr.trim()}`);
    if (result.error) lines.push(`error: ${result.error.message}`);

    return new vscode.LanguageModelToolResult([
      new vscode.LanguageModelTextPart(lines.join('\n')),
    ]);
  }

  private getDangerReason(action: GitInput['action'], args: string[]): string | null {
    const has = (flag: string): boolean => args.includes(flag);
    if (action === 'push' && (has('--force') || has('-f') || args.some((a) => a.startsWith('--force-with-lease')))) {
      return 'force push';
    }
    if (action === 'branch' && has('-D')) {
      return 'forced branch delete';
    }
    return null;
  }

  async prepareInvocation(
    options: vscode.LanguageModelToolInvocationPrepareOptions<GitInput>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.PreparedToolInvocation> {
    return {
      invocationMessage: `Git: ${options.input.action}`,
    };
  }
}

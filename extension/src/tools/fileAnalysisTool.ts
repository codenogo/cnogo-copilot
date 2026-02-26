import * as vscode from 'vscode';

interface FileAnalysisInput {
  path: string;
  startLine?: number;
  endLine?: number;
}

export class FileAnalysisTool implements vscode.LanguageModelTool<FileAnalysisInput> {
  readonly name = 'cnogo_analyzeFile';

  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<FileAnalysisInput>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const { path: filePath, startLine, endLine } = options.input;

    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!workspaceRoot) {
      return new vscode.LanguageModelToolResult([
        new vscode.LanguageModelTextPart('Error: No workspace folder open'),
      ]);
    }

    const fullPath = filePath.startsWith('/') ? filePath : `${workspaceRoot}/${filePath}`;
    const uri = vscode.Uri.file(fullPath);

    try {
      const data = await vscode.workspace.fs.readFile(uri);
      let content = Buffer.from(data).toString('utf-8');
      const lines = content.split('\n');

      if (startLine !== undefined || endLine !== undefined) {
        const start = (startLine ?? 1) - 1;
        const end = endLine ?? lines.length;
        const sliced = lines.slice(start, end);
        content = sliced.map((line, i) => `${start + i + 1}: ${line}`).join('\n');
      } else {
        content = lines.map((line, i) => `${i + 1}: ${line}`).join('\n');
      }

      const relativePath = vscode.workspace.asRelativePath(uri);
      return new vscode.LanguageModelToolResult([
        new vscode.LanguageModelTextPart(`File: ${relativePath} (${lines.length} lines)\n\n${content}`),
      ]);
    } catch {
      return new vscode.LanguageModelToolResult([
        new vscode.LanguageModelTextPart(`Error: File not found: ${filePath}`),
      ]);
    }
  }

  async prepareInvocation(
    options: vscode.LanguageModelToolInvocationPrepareOptions<FileAnalysisInput>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.PreparedToolInvocation> {
    return {
      invocationMessage: `Reading file: ${options.input.path}`,
    };
  }
}

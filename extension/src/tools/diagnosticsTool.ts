import * as vscode from 'vscode';

export class DiagnosticsTool implements vscode.LanguageModelTool<{ uri?: string }> {
  readonly name = 'cnogo_getDiagnostics';

  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<{ uri?: string }>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const { uri } = options.input;

    let diagnostics: [vscode.Uri, readonly vscode.Diagnostic[]][];

    if (uri) {
      const targetUri = vscode.Uri.file(uri);
      const diags = vscode.languages.getDiagnostics(targetUri);
      diagnostics = [[targetUri, diags]];
    } else {
      diagnostics = vscode.languages.getDiagnostics();
    }

    const results: Array<{ file: string; severity: string; line: number; message: string; source: string }> = [];

    for (const [fileUri, diags] of diagnostics) {
      for (const diag of diags) {
        results.push({
          file: vscode.workspace.asRelativePath(fileUri),
          severity: vscode.DiagnosticSeverity[diag.severity],
          line: diag.range.start.line + 1,
          message: diag.message,
          source: diag.source ?? 'unknown',
        });
      }
    }

    const summary = results.length === 0
      ? 'No diagnostics found.'
      : `Found ${results.length} diagnostic(s):\n${results.map((r) =>
          `  [${r.severity}] ${r.file}:${r.line} — ${r.message} (${r.source})`
        ).join('\n')}`;

    return new vscode.LanguageModelToolResult([
      new vscode.LanguageModelTextPart(summary),
    ]);
  }

  async prepareInvocation(
    _options: vscode.LanguageModelToolInvocationPrepareOptions<{ uri?: string }>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.PreparedToolInvocation> {
    return {
      invocationMessage: 'Getting editor diagnostics...',
    };
  }
}

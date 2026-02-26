import * as vscode from 'vscode';

interface AnnotationInput {
  file: string;
  line: number;
  message: string;
  severity: 'error' | 'warning' | 'info';
  axis?: string;
}

export class ReviewAnnotationTool implements vscode.LanguageModelTool<AnnotationInput> {
  readonly name = 'cnogo_annotate';
  private readonly collection: vscode.DiagnosticCollection;

  constructor() {
    this.collection = vscode.languages.createDiagnosticCollection('cnogo-review');
  }

  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<AnnotationInput>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const { file, line, message, severity, axis } = options.input;

    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!workspaceRoot) {
      return new vscode.LanguageModelToolResult([
        new vscode.LanguageModelTextPart('Error: No workspace folder open'),
      ]);
    }

    const fullPath = file.startsWith('/') ? file : `${workspaceRoot}/${file}`;
    const uri = vscode.Uri.file(fullPath);

    const severityMap: Record<string, vscode.DiagnosticSeverity> = {
      error: vscode.DiagnosticSeverity.Error,
      warning: vscode.DiagnosticSeverity.Warning,
      info: vscode.DiagnosticSeverity.Information,
    };

    const range = new vscode.Range(
      new vscode.Position(Math.max(0, line - 1), 0),
      new vscode.Position(Math.max(0, line - 1), Number.MAX_SAFE_INTEGER),
    );

    const displayMessage = axis ? `[${axis}] ${message}` : message;
    const diagnostic = new vscode.Diagnostic(range, displayMessage, severityMap[severity]);
    diagnostic.source = 'cnogo-review';

    // Append to existing diagnostics for this file
    const existing = this.collection.get(uri) ?? [];
    this.collection.set(uri, [...existing, diagnostic]);

    return new vscode.LanguageModelToolResult([
      new vscode.LanguageModelTextPart(`Annotation added: ${file}:${line} [${severity}] ${displayMessage}`),
    ]);
  }

  async prepareInvocation(
    options: vscode.LanguageModelToolInvocationPrepareOptions<AnnotationInput>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.PreparedToolInvocation> {
    return {
      invocationMessage: `Annotating ${options.input.file}:${options.input.line}`,
    };
  }

  /**
   * Clear all review annotations.
   */
  clearAnnotations(): void {
    this.collection.clear();
  }

  dispose(): void {
    this.collection.dispose();
  }
}

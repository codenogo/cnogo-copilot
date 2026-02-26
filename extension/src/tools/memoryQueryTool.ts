import * as vscode from 'vscode';
import type { MemoryService, MemoryQuery } from '../memory/memoryService.js';

interface MemoryQueryInput {
  query: MemoryQuery;
  id?: string;
  feature?: string;
  status?: string;
  type?: string;
  limit?: number;
}

export class MemoryQueryTool implements vscode.LanguageModelTool<MemoryQueryInput> {
  readonly name = 'cnogo_memoryQuery';
  private readonly memoryService: MemoryService;

  constructor(memoryService: MemoryService) {
    this.memoryService = memoryService;
  }

  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<MemoryQueryInput>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const args: Record<string, unknown> = {
      id: options.input.id,
      feature: options.input.feature,
      status: options.input.status,
      type: options.input.type,
      limit: options.input.limit,
    };

    const result = await this.memoryService.execute({
      command: options.input.query,
      args,
    });

    if (!result.ok) {
      const errorText = result.error ?? (result.stderr.trim() || 'Unknown memory query error');
      return new vscode.LanguageModelToolResult([
        new vscode.LanguageModelTextPart(`Memory query error: ${errorText}`),
      ]);
    }

    return new vscode.LanguageModelToolResult([
      new vscode.LanguageModelTextPart(result.stdout),
    ]);
  }

  async prepareInvocation(
    options: vscode.LanguageModelToolInvocationPrepareOptions<MemoryQueryInput>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.PreparedToolInvocation> {
    return {
      invocationMessage: `Memory: ${options.input.query}`,
    };
  }
}

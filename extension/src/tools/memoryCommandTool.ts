import * as vscode from 'vscode';
import type { MemoryService } from '../memory/memoryService.js';
import type { MemoryCommandName } from '../memory/core/types.js';

interface GenericMemoryToolInput {
  [key: string]: unknown;
}

export class MemoryCommandTool implements vscode.LanguageModelTool<GenericMemoryToolInput> {
  readonly name: string;
  private readonly command: MemoryCommandName;
  private readonly memoryService: MemoryService;

  constructor(name: string, command: MemoryCommandName, memoryService: MemoryService) {
    this.name = name;
    this.command = command;
    this.memoryService = memoryService;
  }

  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<GenericMemoryToolInput>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const result = await this.memoryService.execute({
      command: this.command,
      args: { ...options.input },
      json: options.input.json === true,
    });

    if (!result.ok) {
      return new vscode.LanguageModelToolResult([
        new vscode.LanguageModelTextPart(`Memory error (${this.command}): ${result.error ?? result.stderr}`),
      ]);
    }

    return new vscode.LanguageModelToolResult([
      new vscode.LanguageModelTextPart(result.stdout),
    ]);
  }

  async prepareInvocation(
    _options: vscode.LanguageModelToolInvocationPrepareOptions<GenericMemoryToolInput>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.PreparedToolInvocation> {
    return {
      invocationMessage: `Memory command: ${this.command}`,
    };
  }
}

import * as vscode from 'vscode';
import { ArtifactManager } from '../artifacts/artifactManager.js';
import type { ArtifactType, ContextArtifact, PlanArtifact, SummaryArtifact, ReviewArtifact, VerifyArtifact } from '../types/index.js';

type ArtifactData = ContextArtifact | PlanArtifact | SummaryArtifact | ReviewArtifact | VerifyArtifact;

interface ArtifactInput {
  action: 'read' | 'write' | 'validate' | 'list' | 'render';
  feature: string;
  type?: ArtifactType;
  planNumber?: number;
  data?: Record<string, unknown>;
}

export class ArtifactTool implements vscode.LanguageModelTool<ArtifactInput> {
  readonly name = 'cnogo_artifact';
  private readonly manager: ArtifactManager;

  constructor() {
    this.manager = new ArtifactManager();
  }

  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<ArtifactInput>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const { action, feature, type, planNumber, data } = options.input;

    switch (action) {
      case 'read': {
        if (!type) return this.error('type is required for read');
        const artifact = await this.manager.read(feature, type, planNumber);
        if (!artifact) return this.error(`${type} artifact not found for "${feature}"`);
        return this.text(JSON.stringify(artifact, null, 2));
      }

      case 'write': {
        if (!type || !data) return this.error('type and data are required for write');
        const result = await this.manager.write(feature, type, data as unknown as ArtifactData, planNumber);
        if (!result.ok) return this.error(`Validation failed:\n${result.errors?.join('\n')}`);
        return this.text(`${type} artifact written for "${feature}"`);
      }

      case 'validate': {
        if (!type) return this.error('type is required for validate');
        const validation = await this.manager.validate(feature, type, planNumber);
        if (validation.valid) return this.text(`${type} artifact is valid`);
        return this.text(`${type} artifact validation failed:\n${validation.errors?.join('\n')}`);
      }

      case 'list': {
        const artifacts = await this.manager.listArtifacts(feature);
        if (artifacts.length === 0) return this.text(`No artifacts found for "${feature}"`);
        const list = artifacts.map((a) => `${a.type}: ${a.valid ? 'valid' : 'INVALID'} — ${a.path}`).join('\n');
        return this.text(list);
      }

      case 'render': {
        if (!type) return this.error('type is required for render');
        const markdown = await this.manager.render(feature, type, planNumber);
        if (!markdown) return this.error(`${type} artifact not found for "${feature}"`);
        return this.text(markdown);
      }

      default:
        return this.error(`Unknown action: ${action}`);
    }
  }

  private text(content: string): vscode.LanguageModelToolResult {
    return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(content)]);
  }

  private error(message: string): vscode.LanguageModelToolResult {
    return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(`Error: ${message}`)]);
  }

  async prepareInvocation(
    options: vscode.LanguageModelToolInvocationPrepareOptions<ArtifactInput>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.PreparedToolInvocation> {
    return {
      invocationMessage: `Artifact ${options.input.action}: ${options.input.type ?? 'all'} for ${options.input.feature}`,
    };
  }
}

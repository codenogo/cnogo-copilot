import * as vscode from 'vscode';
import * as path from 'path';
import { ArtifactType, ContextArtifact, PlanArtifact, SummaryArtifact, ReviewArtifact, VerifyArtifact } from '../types/index.js';
import { ArtifactValidator } from './artifactValidator.js';
import { ArtifactRenderer } from './artifactRenderer.js';

type ArtifactData = ContextArtifact | PlanArtifact | SummaryArtifact | ReviewArtifact | VerifyArtifact;

export class ArtifactManager {
  private static readonly FEATURE_SLUG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
  private readonly validator: ArtifactValidator;
  private readonly renderer: ArtifactRenderer;

  constructor() {
    this.validator = new ArtifactValidator();
    this.renderer = new ArtifactRenderer();
  }

  /**
   * Get the artifact directory for a feature.
   */
  getArtifactDir(feature: string): string {
    this.assertValidFeatureSlug(feature);
    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!workspaceRoot) throw new Error('No workspace folder open');
    return path.join(workspaceRoot, 'docs', 'planning', 'work', 'features', feature);
  }

  /**
   * Resolve the file path for an artifact.
   */
  getArtifactPath(feature: string, type: ArtifactType, planNumber?: number): string {
    const dir = this.getArtifactDir(feature);
    switch (type) {
      case 'CONTEXT': return path.join(dir, 'CONTEXT.json');
      case 'PLAN': return path.join(dir, `${String(this.normalizePlanNumber(planNumber)).padStart(2, '0')}-PLAN.json`);
      case 'SUMMARY': return path.join(dir, `${String(this.normalizePlanNumber(planNumber)).padStart(2, '0')}-SUMMARY.json`);
      case 'REVIEW': return path.join(dir, 'REVIEW.json');
      case 'VERIFY': return path.join(dir, 'VERIFICATION.json');
    }
  }

  /**
   * Read and parse an artifact from disk, with schema validation.
   */
  async read<T extends ArtifactData>(feature: string, type: ArtifactType, planNumber?: number): Promise<T | null> {
    try {
      const filePath = this.getArtifactPath(feature, type, planNumber);
      const uri = vscode.Uri.file(filePath);
      const data = await vscode.workspace.fs.readFile(uri);
      const parsed: unknown = JSON.parse(Buffer.from(data).toString('utf-8'));
      const validation = this.validator.validate(type, parsed);
      if (!validation.valid) {
        console.warn(`Artifact validation failed for ${type} (${feature})`, validation.errors);
        return null;
      }
      return parsed as T;
    } catch {
      return null;
    }
  }

  /**
   * Write an artifact to disk with validation.
   */
  async write(feature: string, type: ArtifactType, data: ArtifactData, planNumber?: number): Promise<{ ok: boolean; errors?: string[] }> {
    const validation = this.validator.validate(type, data);
    if (!validation.valid) {
      return { ok: false, errors: validation.errors };
    }

    try {
      const filePath = this.getArtifactPath(feature, type, planNumber);
      const uri = vscode.Uri.file(filePath);

      // Ensure directory exists
      const dirUri = vscode.Uri.file(path.dirname(filePath));
      await vscode.workspace.fs.createDirectory(dirUri);
      const content = JSON.stringify(data, null, 2) + '\n';
      await vscode.workspace.fs.writeFile(uri, Buffer.from(content, 'utf-8'));
      return { ok: true };
    } catch (error) {
      return { ok: false, errors: [(error as Error).message] };
    }
  }

  /**
   * Check if an artifact exists.
   */
  async exists(feature: string, type: ArtifactType, planNumber?: number): Promise<boolean> {
    try {
      const filePath = this.getArtifactPath(feature, type, planNumber);
      const uri = vscode.Uri.file(filePath);
      await vscode.workspace.fs.stat(uri);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Validate an artifact from disk.
   */
  async validate(feature: string, type: ArtifactType, planNumber?: number): Promise<{ valid: boolean; errors?: string[] }> {
    const data = await this.read(feature, type, planNumber);
    if (!data) return { valid: false, errors: [`${type} artifact not found for feature "${feature}"`] };
    return this.validator.validate(type, data);
  }

  /**
   * Render an artifact to Markdown.
   */
  async render(feature: string, type: ArtifactType, planNumber?: number): Promise<string | null> {
    const data = await this.read(feature, type, planNumber);
    if (!data) return null;
    return this.renderer.render(type, data);
  }

  /**
   * List all artifacts for a feature.
   */
  async listArtifacts(feature: string): Promise<Array<{ type: ArtifactType; path: string; valid: boolean }>> {
    const results: Array<{ type: ArtifactType; path: string; valid: boolean }> = [];
    let dir: string;
    try {
      dir = this.getArtifactDir(feature);
    } catch {
      return results;
    }

    const dirUri = vscode.Uri.file(dir);
    let entries: [string, vscode.FileType][];
    try {
      entries = await vscode.workspace.fs.readDirectory(dirUri);
    } catch {
      return results;
    }

    for (const [name, fileType] of entries) {
      if (fileType !== vscode.FileType.File) continue;
      const parsed = this.parseArtifactFileName(name);
      if (!parsed) continue;
      const validation = await this.validate(feature, parsed.type, parsed.planNumber);
      results.push({
        type: parsed.type,
        path: path.join(dir, name),
        valid: validation.valid,
      });
    }

    return results.sort((a, b) => a.path.localeCompare(b.path));
  }

  private normalizePlanNumber(planNumber?: number): number {
    const n = planNumber ?? 1;
    if (!Number.isInteger(n) || n < 1 || n > 99) {
      throw new Error(`Invalid plan number: ${String(planNumber)}`);
    }
    return n;
  }

  private assertValidFeatureSlug(feature: string): void {
    if (!ArtifactManager.FEATURE_SLUG_PATTERN.test(feature) || feature.includes('..') || feature.includes('/') || feature.includes('\\')) {
      throw new Error(`Invalid feature slug: "${feature}"`);
    }
  }

  private parseArtifactFileName(name: string): { type: ArtifactType; planNumber?: number } | null {
    if (name === 'CONTEXT.json') return { type: 'CONTEXT' };
    if (name === 'REVIEW.json') return { type: 'REVIEW' };
    if (name === 'VERIFICATION.json') return { type: 'VERIFY' };

    const planMatch = /^(\d{2})-PLAN\.json$/.exec(name);
    if (planMatch) return { type: 'PLAN', planNumber: Number.parseInt(planMatch[1], 10) };

    const summaryMatch = /^(\d{2})-SUMMARY\.json$/.exec(name);
    if (summaryMatch) return { type: 'SUMMARY', planNumber: Number.parseInt(summaryMatch[1], 10) };

    return null;
  }
}

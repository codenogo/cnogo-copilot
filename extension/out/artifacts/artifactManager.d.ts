import { ArtifactType, ContextArtifact, PlanArtifact, SummaryArtifact, ReviewArtifact, VerifyArtifact } from '../types/index.js';
type ArtifactData = ContextArtifact | PlanArtifact | SummaryArtifact | ReviewArtifact | VerifyArtifact;
export declare class ArtifactManager {
    private static readonly FEATURE_SLUG_PATTERN;
    private readonly validator;
    private readonly renderer;
    constructor();
    /**
     * Get the artifact directory for a feature.
     */
    getArtifactDir(feature: string): string;
    /**
     * Resolve the file path for an artifact.
     */
    getArtifactPath(feature: string, type: ArtifactType, planNumber?: number): string;
    /**
     * Read and parse an artifact from disk, with schema validation.
     */
    read<T extends ArtifactData>(feature: string, type: ArtifactType, planNumber?: number): Promise<T | null>;
    /**
     * Write an artifact to disk with validation.
     */
    write(feature: string, type: ArtifactType, data: ArtifactData, planNumber?: number): Promise<{
        ok: boolean;
        errors?: string[];
    }>;
    /**
     * Check if an artifact exists.
     */
    exists(feature: string, type: ArtifactType, planNumber?: number): Promise<boolean>;
    /**
     * Validate an artifact from disk.
     */
    validate(feature: string, type: ArtifactType, planNumber?: number): Promise<{
        valid: boolean;
        errors?: string[];
    }>;
    /**
     * Render an artifact to Markdown.
     */
    render(feature: string, type: ArtifactType, planNumber?: number): Promise<string | null>;
    /**
     * List all artifacts for a feature.
     */
    listArtifacts(feature: string): Promise<Array<{
        type: ArtifactType;
        path: string;
        valid: boolean;
    }>>;
    private normalizePlanNumber;
    private assertValidFeatureSlug;
    private parseArtifactFileName;
}
export {};

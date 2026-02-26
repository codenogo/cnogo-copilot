import { ArtifactType } from '../types/index.js';
export declare class ArtifactValidator {
    private readonly ajv;
    private readonly validators;
    constructor();
    /**
     * Validate data against an artifact schema.
     */
    validate(type: ArtifactType | 'WORKFLOW', data: unknown): {
        valid: boolean;
        errors?: string[];
    };
    /**
     * Validate a raw JSON string.
     */
    validateJson(type: ArtifactType | 'WORKFLOW', json: string): {
        valid: boolean;
        errors?: string[];
        data?: unknown;
    };
}

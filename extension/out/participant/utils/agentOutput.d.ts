import type { ContextArtifact } from '../../types/index.js';
export declare function extractJsonPayload(text: string): unknown | null;
export declare function parseDiscussDraft(text: string): Pick<ContextArtifact, 'decisions' | 'requirements' | 'constraints' | 'outOfScope'>;

import Ajv2020, { ValidateFunction } from 'ajv/dist/2020.js';
import { ArtifactType } from '../types/index.js';

import contextSchema from './schemas/CONTEXT.schema.json';
import planSchema from './schemas/PLAN.schema.json';
import summarySchema from './schemas/SUMMARY.schema.json';
import reviewSchema from './schemas/REVIEW.schema.json';
import verifySchema from './schemas/VERIFY.schema.json';
import workflowSchema from './schemas/WORKFLOW.schema.json';

export class ArtifactValidator {
  private readonly ajv: Ajv2020;
  private readonly validators: Map<string, ValidateFunction>;

  constructor() {
    this.ajv = new Ajv2020({ allErrors: true, strict: false });
    this.validators = new Map();

    // Register all schemas
    const schemas: Record<string, object> = {
      CONTEXT: contextSchema,
      PLAN: planSchema,
      SUMMARY: summarySchema,
      REVIEW: reviewSchema,
      VERIFY: verifySchema,
      WORKFLOW: workflowSchema,
    };

    for (const [name, schema] of Object.entries(schemas)) {
      this.validators.set(name, this.ajv.compile(schema));
    }
  }

  /**
   * Validate data against an artifact schema.
   */
  validate(type: ArtifactType | 'WORKFLOW', data: unknown): { valid: boolean; errors?: string[] } {
    const validator = this.validators.get(type);
    if (!validator) {
      return { valid: false, errors: [`Unknown artifact type: ${type}`] };
    }

    const valid = validator(data);
    if (valid) {
      return { valid: true };
    }

    const errors = (validator.errors ?? []).map((err) => {
      const path = err.instancePath || '/';
      return `${path}: ${err.message}${err.params ? ` (${JSON.stringify(err.params)})` : ''}`;
    });

    return { valid: false, errors };
  }

  /**
   * Validate a raw JSON string.
   */
  validateJson(type: ArtifactType | 'WORKFLOW', json: string): { valid: boolean; errors?: string[]; data?: unknown } {
    let data: unknown;
    try {
      data = JSON.parse(json);
    } catch (e) {
      return { valid: false, errors: [`Invalid JSON: ${(e as Error).message}`] };
    }
    const result = this.validate(type, data);
    return { ...result, data: result.valid ? data : undefined };
  }
}

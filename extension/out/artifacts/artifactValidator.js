"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ArtifactValidator = void 0;
const _2020_js_1 = __importDefault(require("ajv/dist/2020.js"));
const CONTEXT_schema_json_1 = __importDefault(require("./schemas/CONTEXT.schema.json"));
const PLAN_schema_json_1 = __importDefault(require("./schemas/PLAN.schema.json"));
const SUMMARY_schema_json_1 = __importDefault(require("./schemas/SUMMARY.schema.json"));
const REVIEW_schema_json_1 = __importDefault(require("./schemas/REVIEW.schema.json"));
const VERIFY_schema_json_1 = __importDefault(require("./schemas/VERIFY.schema.json"));
const WORKFLOW_schema_json_1 = __importDefault(require("./schemas/WORKFLOW.schema.json"));
class ArtifactValidator {
    ajv;
    validators;
    constructor() {
        this.ajv = new _2020_js_1.default({ allErrors: true, strict: false });
        this.validators = new Map();
        // Register all schemas
        const schemas = {
            CONTEXT: CONTEXT_schema_json_1.default,
            PLAN: PLAN_schema_json_1.default,
            SUMMARY: SUMMARY_schema_json_1.default,
            REVIEW: REVIEW_schema_json_1.default,
            VERIFY: VERIFY_schema_json_1.default,
            WORKFLOW: WORKFLOW_schema_json_1.default,
        };
        for (const [name, schema] of Object.entries(schemas)) {
            this.validators.set(name, this.ajv.compile(schema));
        }
    }
    /**
     * Validate data against an artifact schema.
     */
    validate(type, data) {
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
    validateJson(type, json) {
        let data;
        try {
            data = JSON.parse(json);
        }
        catch (e) {
            return { valid: false, errors: [`Invalid JSON: ${e.message}`] };
        }
        const result = this.validate(type, data);
        return { ...result, data: result.valid ? data : undefined };
    }
}
exports.ArtifactValidator = ArtifactValidator;
//# sourceMappingURL=artifactValidator.js.map
"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.ArtifactManager = void 0;
const vscode = __importStar(require("vscode"));
const path = __importStar(require("path"));
const artifactValidator_js_1 = require("./artifactValidator.js");
const artifactRenderer_js_1 = require("./artifactRenderer.js");
class ArtifactManager {
    static FEATURE_SLUG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
    validator;
    renderer;
    constructor() {
        this.validator = new artifactValidator_js_1.ArtifactValidator();
        this.renderer = new artifactRenderer_js_1.ArtifactRenderer();
    }
    /**
     * Get the artifact directory for a feature.
     */
    getArtifactDir(feature) {
        this.assertValidFeatureSlug(feature);
        const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        if (!workspaceRoot)
            throw new Error('No workspace folder open');
        return path.join(workspaceRoot, 'docs', 'planning', 'work', 'features', feature);
    }
    /**
     * Resolve the file path for an artifact.
     */
    getArtifactPath(feature, type, planNumber) {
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
    async read(feature, type, planNumber) {
        try {
            const filePath = this.getArtifactPath(feature, type, planNumber);
            const uri = vscode.Uri.file(filePath);
            const data = await vscode.workspace.fs.readFile(uri);
            const parsed = JSON.parse(Buffer.from(data).toString('utf-8'));
            const validation = this.validator.validate(type, parsed);
            if (!validation.valid) {
                console.warn(`Artifact validation failed for ${type} (${feature})`, validation.errors);
                return null;
            }
            return parsed;
        }
        catch {
            return null;
        }
    }
    /**
     * Write an artifact to disk with validation.
     */
    async write(feature, type, data, planNumber) {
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
        }
        catch (error) {
            return { ok: false, errors: [error.message] };
        }
    }
    /**
     * Check if an artifact exists.
     */
    async exists(feature, type, planNumber) {
        try {
            const filePath = this.getArtifactPath(feature, type, planNumber);
            const uri = vscode.Uri.file(filePath);
            await vscode.workspace.fs.stat(uri);
            return true;
        }
        catch {
            return false;
        }
    }
    /**
     * Validate an artifact from disk.
     */
    async validate(feature, type, planNumber) {
        const data = await this.read(feature, type, planNumber);
        if (!data)
            return { valid: false, errors: [`${type} artifact not found for feature "${feature}"`] };
        return this.validator.validate(type, data);
    }
    /**
     * Render an artifact to Markdown.
     */
    async render(feature, type, planNumber) {
        const data = await this.read(feature, type, planNumber);
        if (!data)
            return null;
        return this.renderer.render(type, data);
    }
    /**
     * List all artifacts for a feature.
     */
    async listArtifacts(feature) {
        const results = [];
        let dir;
        try {
            dir = this.getArtifactDir(feature);
        }
        catch {
            return results;
        }
        const dirUri = vscode.Uri.file(dir);
        let entries;
        try {
            entries = await vscode.workspace.fs.readDirectory(dirUri);
        }
        catch {
            return results;
        }
        for (const [name, fileType] of entries) {
            if (fileType !== vscode.FileType.File)
                continue;
            const parsed = this.parseArtifactFileName(name);
            if (!parsed)
                continue;
            const validation = await this.validate(feature, parsed.type, parsed.planNumber);
            results.push({
                type: parsed.type,
                path: path.join(dir, name),
                valid: validation.valid,
            });
        }
        return results.sort((a, b) => a.path.localeCompare(b.path));
    }
    normalizePlanNumber(planNumber) {
        const n = planNumber ?? 1;
        if (!Number.isInteger(n) || n < 1 || n > 99) {
            throw new Error(`Invalid plan number: ${String(planNumber)}`);
        }
        return n;
    }
    assertValidFeatureSlug(feature) {
        if (!ArtifactManager.FEATURE_SLUG_PATTERN.test(feature) || feature.includes('..') || feature.includes('/') || feature.includes('\\')) {
            throw new Error(`Invalid feature slug: "${feature}"`);
        }
    }
    parseArtifactFileName(name) {
        if (name === 'CONTEXT.json')
            return { type: 'CONTEXT' };
        if (name === 'REVIEW.json')
            return { type: 'REVIEW' };
        if (name === 'VERIFICATION.json')
            return { type: 'VERIFY' };
        const planMatch = /^(\d{2})-PLAN\.json$/.exec(name);
        if (planMatch)
            return { type: 'PLAN', planNumber: Number.parseInt(planMatch[1], 10) };
        const summaryMatch = /^(\d{2})-SUMMARY\.json$/.exec(name);
        if (summaryMatch)
            return { type: 'SUMMARY', planNumber: Number.parseInt(summaryMatch[1], 10) };
        return null;
    }
}
exports.ArtifactManager = ArtifactManager;
//# sourceMappingURL=artifactManager.js.map
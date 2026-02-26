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
exports.ArtifactTool = void 0;
const vscode = __importStar(require("vscode"));
const artifactManager_js_1 = require("../artifacts/artifactManager.js");
class ArtifactTool {
    name = 'cnogo_artifact';
    manager;
    constructor() {
        this.manager = new artifactManager_js_1.ArtifactManager();
    }
    async invoke(options, _token) {
        const { action, feature, type, planNumber, data } = options.input;
        switch (action) {
            case 'read': {
                if (!type)
                    return this.error('type is required for read');
                const artifact = await this.manager.read(feature, type, planNumber);
                if (!artifact)
                    return this.error(`${type} artifact not found for "${feature}"`);
                return this.text(JSON.stringify(artifact, null, 2));
            }
            case 'write': {
                if (!type || !data)
                    return this.error('type and data are required for write');
                const result = await this.manager.write(feature, type, data, planNumber);
                if (!result.ok)
                    return this.error(`Validation failed:\n${result.errors?.join('\n')}`);
                return this.text(`${type} artifact written for "${feature}"`);
            }
            case 'validate': {
                if (!type)
                    return this.error('type is required for validate');
                const validation = await this.manager.validate(feature, type, planNumber);
                if (validation.valid)
                    return this.text(`${type} artifact is valid`);
                return this.text(`${type} artifact validation failed:\n${validation.errors?.join('\n')}`);
            }
            case 'list': {
                const artifacts = await this.manager.listArtifacts(feature);
                if (artifacts.length === 0)
                    return this.text(`No artifacts found for "${feature}"`);
                const list = artifacts.map((a) => `${a.type}: ${a.valid ? 'valid' : 'INVALID'} — ${a.path}`).join('\n');
                return this.text(list);
            }
            case 'render': {
                if (!type)
                    return this.error('type is required for render');
                const markdown = await this.manager.render(feature, type, planNumber);
                if (!markdown)
                    return this.error(`${type} artifact not found for "${feature}"`);
                return this.text(markdown);
            }
            default:
                return this.error(`Unknown action: ${action}`);
        }
    }
    text(content) {
        return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(content)]);
    }
    error(message) {
        return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(`Error: ${message}`)]);
    }
    async prepareInvocation(options, _token) {
        return {
            invocationMessage: `Artifact ${options.input.action}: ${options.input.type ?? 'all'} for ${options.input.feature}`,
        };
    }
}
exports.ArtifactTool = ArtifactTool;
//# sourceMappingURL=artifactTool.js.map
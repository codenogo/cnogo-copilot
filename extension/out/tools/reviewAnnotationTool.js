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
exports.ReviewAnnotationTool = void 0;
const vscode = __importStar(require("vscode"));
class ReviewAnnotationTool {
    name = 'cnogo_annotate';
    collection;
    constructor() {
        this.collection = vscode.languages.createDiagnosticCollection('cnogo-review');
    }
    async invoke(options, _token) {
        const { file, line, message, severity, axis } = options.input;
        const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        if (!workspaceRoot) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart('Error: No workspace folder open'),
            ]);
        }
        const fullPath = file.startsWith('/') ? file : `${workspaceRoot}/${file}`;
        const uri = vscode.Uri.file(fullPath);
        const severityMap = {
            error: vscode.DiagnosticSeverity.Error,
            warning: vscode.DiagnosticSeverity.Warning,
            info: vscode.DiagnosticSeverity.Information,
        };
        const range = new vscode.Range(new vscode.Position(Math.max(0, line - 1), 0), new vscode.Position(Math.max(0, line - 1), Number.MAX_SAFE_INTEGER));
        const displayMessage = axis ? `[${axis}] ${message}` : message;
        const diagnostic = new vscode.Diagnostic(range, displayMessage, severityMap[severity]);
        diagnostic.source = 'cnogo-review';
        // Append to existing diagnostics for this file
        const existing = this.collection.get(uri) ?? [];
        this.collection.set(uri, [...existing, diagnostic]);
        return new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart(`Annotation added: ${file}:${line} [${severity}] ${displayMessage}`),
        ]);
    }
    async prepareInvocation(options, _token) {
        return {
            invocationMessage: `Annotating ${options.input.file}:${options.input.line}`,
        };
    }
    /**
     * Clear all review annotations.
     */
    clearAnnotations() {
        this.collection.clear();
    }
    dispose() {
        this.collection.dispose();
    }
}
exports.ReviewAnnotationTool = ReviewAnnotationTool;
//# sourceMappingURL=reviewAnnotationTool.js.map
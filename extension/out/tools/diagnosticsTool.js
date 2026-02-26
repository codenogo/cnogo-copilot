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
exports.DiagnosticsTool = void 0;
const vscode = __importStar(require("vscode"));
class DiagnosticsTool {
    name = 'cnogo_getDiagnostics';
    async invoke(options, _token) {
        const { uri } = options.input;
        let diagnostics;
        if (uri) {
            const targetUri = vscode.Uri.file(uri);
            const diags = vscode.languages.getDiagnostics(targetUri);
            diagnostics = [[targetUri, diags]];
        }
        else {
            diagnostics = vscode.languages.getDiagnostics();
        }
        const results = [];
        for (const [fileUri, diags] of diagnostics) {
            for (const diag of diags) {
                results.push({
                    file: vscode.workspace.asRelativePath(fileUri),
                    severity: vscode.DiagnosticSeverity[diag.severity],
                    line: diag.range.start.line + 1,
                    message: diag.message,
                    source: diag.source ?? 'unknown',
                });
            }
        }
        const summary = results.length === 0
            ? 'No diagnostics found.'
            : `Found ${results.length} diagnostic(s):\n${results.map((r) => `  [${r.severity}] ${r.file}:${r.line} — ${r.message} (${r.source})`).join('\n')}`;
        return new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart(summary),
        ]);
    }
    async prepareInvocation(_options, _token) {
        return {
            invocationMessage: 'Getting editor diagnostics...',
        };
    }
}
exports.DiagnosticsTool = DiagnosticsTool;
//# sourceMappingURL=diagnosticsTool.js.map
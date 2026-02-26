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
exports.FileAnalysisTool = void 0;
const vscode = __importStar(require("vscode"));
class FileAnalysisTool {
    name = 'cnogo_analyzeFile';
    async invoke(options, _token) {
        const { path: filePath, startLine, endLine } = options.input;
        const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        if (!workspaceRoot) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart('Error: No workspace folder open'),
            ]);
        }
        const fullPath = filePath.startsWith('/') ? filePath : `${workspaceRoot}/${filePath}`;
        const uri = vscode.Uri.file(fullPath);
        try {
            const data = await vscode.workspace.fs.readFile(uri);
            let content = Buffer.from(data).toString('utf-8');
            const lines = content.split('\n');
            if (startLine !== undefined || endLine !== undefined) {
                const start = (startLine ?? 1) - 1;
                const end = endLine ?? lines.length;
                const sliced = lines.slice(start, end);
                content = sliced.map((line, i) => `${start + i + 1}: ${line}`).join('\n');
            }
            else {
                content = lines.map((line, i) => `${i + 1}: ${line}`).join('\n');
            }
            const relativePath = vscode.workspace.asRelativePath(uri);
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(`File: ${relativePath} (${lines.length} lines)\n\n${content}`),
            ]);
        }
        catch {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(`Error: File not found: ${filePath}`),
            ]);
        }
    }
    async prepareInvocation(options, _token) {
        return {
            invocationMessage: `Reading file: ${options.input.path}`,
        };
    }
}
exports.FileAnalysisTool = FileAnalysisTool;
//# sourceMappingURL=fileAnalysisTool.js.map
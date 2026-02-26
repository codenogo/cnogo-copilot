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
exports.GitTool = void 0;
const vscode = __importStar(require("vscode"));
const node_child_process_1 = require("node:child_process");
class GitTool {
    name = 'cnogo_git';
    async invoke(options, _token) {
        const { action, args = [], message, files } = options.input;
        const dangerousReason = this.getDangerReason(action, args);
        if (dangerousReason) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(`BLOCKED: Dangerous git operation (${dangerousReason})`),
            ]);
        }
        if (files?.some((file) => file.trim().length === 0)) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart('Error: Invalid file path in files argument'),
            ]);
        }
        const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        if (!workspaceRoot) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart('Error: No workspace folder open'),
            ]);
        }
        let gitArgs;
        switch (action) {
            case 'status':
                gitArgs = ['status', '--short'];
                break;
            case 'diff':
                gitArgs = ['diff', ...args];
                break;
            case 'log':
                gitArgs = ['log', '--oneline', '-20', ...args];
                break;
            case 'add':
                gitArgs = files?.length ? ['add', ...files] : ['add', '-A'];
                break;
            case 'commit':
                gitArgs = message ? ['commit', '-m', message] : ['commit'];
                break;
            case 'branch':
                gitArgs = ['branch', ...args];
                break;
            case 'checkout':
                gitArgs = ['checkout', ...args];
                break;
            case 'push':
                gitArgs = ['push', ...args];
                break;
            default:
                return new vscode.LanguageModelToolResult([
                    new vscode.LanguageModelTextPart(`Unknown git action: ${action}`),
                ]);
        }
        const result = (0, node_child_process_1.spawnSync)('git', gitArgs, {
            cwd: workspaceRoot,
            encoding: 'utf-8',
            timeout: 30_000,
        });
        const fullCommand = `git ${gitArgs.join(' ')}`;
        const exitCode = result.status ?? (result.error ? 1 : 0);
        const lines = [`$ ${fullCommand}`, `Exit code: ${exitCode}`];
        if (result.stdout?.trim())
            lines.push(`stdout:\n${result.stdout.trim()}`);
        if (result.stderr?.trim())
            lines.push(`stderr:\n${result.stderr.trim()}`);
        if (result.error)
            lines.push(`error: ${result.error.message}`);
        return new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart(lines.join('\n')),
        ]);
    }
    getDangerReason(action, args) {
        const has = (flag) => args.includes(flag);
        if (action === 'push' && (has('--force') || has('-f') || args.some((a) => a.startsWith('--force-with-lease')))) {
            return 'force push';
        }
        if (action === 'branch' && has('-D')) {
            return 'forced branch delete';
        }
        return null;
    }
    async prepareInvocation(options, _token) {
        return {
            invocationMessage: `Git: ${options.input.action}`,
        };
    }
}
exports.GitTool = GitTool;
//# sourceMappingURL=gitTool.js.map
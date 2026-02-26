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
exports.TerminalTool = void 0;
const vscode = __importStar(require("vscode"));
class TerminalTool {
    name = 'cnogo_terminal';
    async invoke(options, _token) {
        const { command, cwd, timeout = 60_000 } = options.input;
        // Security check — block dangerous commands
        const blocked = this.isDangerous(command);
        if (blocked) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(`BLOCKED: ${blocked}`),
            ]);
        }
        const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        const workingDir = cwd ?? workspaceRoot ?? process.cwd();
        try {
            const { stdout, stderr, exitCode } = await this.executeCommand(command, workingDir, timeout);
            const output = [
                `$ ${command}`,
                `Exit code: ${exitCode}`,
            ];
            if (stdout.trim())
                output.push(`stdout:\n${stdout.trim()}`);
            if (stderr.trim())
                output.push(`stderr:\n${stderr.trim()}`);
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(output.join('\n')),
            ]);
        }
        catch (error) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(`Error executing command: ${error.message}`),
            ]);
        }
    }
    isDangerous(command) {
        const patterns = [
            { pattern: /\brm\s+(-rf?|--recursive)\s+\/(?!\w)/i, reason: 'Recursive delete at root' },
            { pattern: /\bsudo\b/i, reason: 'Sudo command' },
            { pattern: /\bchmod\s+777\b/i, reason: 'Insecure permissions' },
            { pattern: /\bgit\s+push\s+.*--force\b/i, reason: 'Force push' },
            { pattern: /\bgit\s+reset\s+--hard\b/i, reason: 'Hard reset' },
            { pattern: /\b(mkfs|dd\s+if=|format)\b/i, reason: 'Destructive disk operation' },
            { pattern: /\bcurl\b.*\|\s*(sh|bash)\b/i, reason: 'Pipe to shell' },
        ];
        for (const { pattern, reason } of patterns) {
            if (pattern.test(command))
                return reason;
        }
        return null;
    }
    executeCommand(command, cwd, timeout) {
        const { spawn } = require('node:child_process');
        return new Promise((resolve, reject) => {
            const proc = spawn('sh', ['-c', command], { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
            let stdout = '';
            let stderr = '';
            proc.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
            proc.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
            proc.on('close', (code) => {
                resolve({ stdout, stderr, exitCode: code ?? 1 });
            });
            proc.on('error', (err) => reject(err));
            setTimeout(() => {
                proc.kill('SIGTERM');
                reject(new Error(`Command timed out after ${timeout}ms`));
            }, timeout);
        });
    }
    async prepareInvocation(options, _token) {
        const dangerous = this.isDangerous(options.input.command);
        return {
            invocationMessage: dangerous
                ? `BLOCKED: ${options.input.command}`
                : `Running: ${options.input.command}`,
            confirmationMessages: dangerous
                ? { title: 'Dangerous Command', message: new vscode.MarkdownString(`**Blocked:** ${dangerous}\n\nCommand: \`${options.input.command}\``) }
                : undefined,
        };
    }
}
exports.TerminalTool = TerminalTool;
//# sourceMappingURL=terminalTool.js.map
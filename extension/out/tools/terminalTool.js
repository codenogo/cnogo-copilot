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
const path = __importStar(require("node:path"));
const node_child_process_1 = require("node:child_process");
const dangerousCommandCheck_js_1 = require("./dangerousCommandCheck.js");
const MAX_OUTPUT = 1_048_576;
class TerminalTool {
    name = 'cnogo_terminal';
    async invoke(options, _token) {
        const { command, cwd, timeout = 60_000 } = options.input;
        // Security check — block dangerous commands
        const blocked = (0, dangerousCommandCheck_js_1.isDangerous)(command);
        if (blocked) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(`BLOCKED: ${blocked}`),
            ]);
        }
        const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        const workingDir = cwd ?? workspaceRoot ?? process.cwd();
        if (workspaceRoot) {
            const resolvedCwd = path.resolve(workingDir);
            const resolvedRoot = path.resolve(workspaceRoot);
            if (!resolvedCwd.startsWith(resolvedRoot)) {
                return new vscode.LanguageModelToolResult([
                    new vscode.LanguageModelTextPart('BLOCKED: Working directory is outside workspace root'),
                ]);
            }
        }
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
            const message = error instanceof Error ? error.message : String(error);
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(`Error executing command: ${message}`),
            ]);
        }
    }
    executeCommand(command, cwd, timeout) {
        return new Promise((resolve, reject) => {
            const proc = (0, node_child_process_1.spawn)('sh', ['-c', command], { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
            let stdout = '';
            let stderr = '';
            proc.stdout.on('data', (chunk) => {
                if (stdout.length + chunk.toString().length > MAX_OUTPUT) {
                    proc.kill('SIGTERM');
                    reject(new Error('Output exceeded 1MB limit'));
                    return;
                }
                stdout += chunk.toString();
            });
            proc.stderr.on('data', (chunk) => {
                if (stderr.length + chunk.toString().length > MAX_OUTPUT) {
                    proc.kill('SIGTERM');
                    reject(new Error('Output exceeded 1MB limit'));
                    return;
                }
                stderr += chunk.toString();
            });
            proc.on('close', (code) => {
                clearTimeout(timer);
                resolve({ stdout, stderr, exitCode: code ?? 1 });
            });
            proc.on('error', (err) => reject(err));
            const timer = setTimeout(() => {
                proc.kill('SIGTERM');
                reject(new Error(`Command timed out after ${timeout}ms`));
            }, timeout);
        });
    }
    async prepareInvocation(options, _token) {
        const dangerous = (0, dangerousCommandCheck_js_1.isDangerous)(options.input.command);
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
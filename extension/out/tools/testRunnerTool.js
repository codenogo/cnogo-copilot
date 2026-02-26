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
exports.TestRunnerTool = void 0;
const vscode = __importStar(require("vscode"));
const node_child_process_1 = require("node:child_process");
const path = __importStar(require("node:path"));
class TestRunnerTool {
    name = 'cnogo_runTests';
    async invoke(options, token) {
        try {
            const { pattern, file } = options.input;
            const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
            if (!workspaceRoot) {
                return new vscode.LanguageModelToolResult([
                    new vscode.LanguageModelTextPart('Error: No workspace folder open'),
                ]);
            }
            const runner = await this.resolveRunner(workspaceRoot, pattern, file);
            if (!runner) {
                return new vscode.LanguageModelToolResult([
                    new vscode.LanguageModelTextPart('No runnable test command found in the workspace.'),
                ]);
            }
            const result = await this.executeCommand(runner.command, runner.args, workspaceRoot, token, 300_000);
            const output = [
                `$ ${runner.command} ${runner.args.join(' ')}`.trim(),
                `Exit code: ${result.exitCode}`,
            ];
            if (result.cancelled)
                output.push('Run cancelled');
            if (result.timedOut)
                output.push('Run timed out after 300000ms');
            if (result.stdout.trim())
                output.push(`stdout:\n${this.compactOutput(result.stdout.trim())}`);
            if (result.stderr.trim())
                output.push(`stderr:\n${this.compactOutput(result.stderr.trim())}`);
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(output.join('\n')),
            ]);
        }
        catch (error) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(`Error running tests: ${error.message}`),
            ]);
        }
    }
    async resolveRunner(workspaceRoot, pattern, file) {
        if (await this.fileExists(workspaceRoot, 'package.json')) {
            try {
                const packageJson = await this.readJson(path.join(workspaceRoot, 'package.json'));
                const scripts = packageJson.scripts ?? {};
                if (scripts.test) {
                    const manager = await this.detectPackageManager(workspaceRoot);
                    const filters = this.nodeTestFilters(pattern, file);
                    if (manager === 'pnpm')
                        return { command: 'pnpm', args: ['test', ...(filters.length ? ['--', ...filters] : [])] };
                    if (manager === 'yarn')
                        return { command: 'yarn', args: ['test', ...(filters.length ? ['--', ...filters] : [])] };
                    if (manager === 'bun')
                        return { command: 'bun', args: ['test', ...filters] };
                    return { command: 'npm', args: ['test', ...(filters.length ? ['--', ...filters] : [])] };
                }
            }
            catch {
                // Invalid package.json, skip to other runner detection.
            }
        }
        if (await this.fileExists(workspaceRoot, 'pytest.ini') || await this.fileExists(workspaceRoot, 'pyproject.toml')) {
            const args = ['-m', 'pytest'];
            if (file)
                args.push(file);
            if (pattern)
                args.push('-k', pattern);
            return { command: 'python3', args };
        }
        return null;
    }
    async detectPackageManager(workspaceRoot) {
        if (await this.fileExists(workspaceRoot, 'pnpm-lock.yaml'))
            return 'pnpm';
        if (await this.fileExists(workspaceRoot, 'yarn.lock'))
            return 'yarn';
        if (await this.fileExists(workspaceRoot, 'bun.lockb'))
            return 'bun';
        return 'npm';
    }
    nodeTestFilters(pattern, file) {
        const filters = [];
        if (pattern)
            filters.push(pattern);
        if (file)
            filters.push(file);
        return filters;
    }
    async executeCommand(command, args, cwd, token, timeoutMs) {
        return new Promise((resolve) => {
            const proc = (0, node_child_process_1.spawn)(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
            let stdout = '';
            let stderr = '';
            let done = false;
            let timedOut = false;
            let cancelled = false;
            const finish = (exitCode) => {
                if (done)
                    return;
                done = true;
                clearTimeout(timeout);
                cancelDisposable.dispose();
                resolve({ exitCode, stdout, stderr, timedOut, cancelled });
            };
            proc.stdout.on('data', (chunk) => {
                stdout += chunk.toString();
            });
            proc.stderr.on('data', (chunk) => {
                stderr += chunk.toString();
            });
            proc.on('error', (err) => {
                stderr += (stderr ? '\n' : '') + err.message;
                finish(1);
            });
            proc.on('close', (code) => {
                finish(code ?? 1);
            });
            const cancelDisposable = token.onCancellationRequested(() => {
                cancelled = true;
                proc.kill('SIGTERM');
            });
            const timeout = setTimeout(() => {
                timedOut = true;
                proc.kill('SIGTERM');
            }, timeoutMs);
        });
    }
    compactOutput(text) {
        const maxChars = 8_000;
        if (text.length <= maxChars)
            return text;
        return `${text.slice(0, maxChars)}\n...[truncated ${text.length - maxChars} chars]`;
    }
    async fileExists(root, relativePath) {
        try {
            await vscode.workspace.fs.stat(vscode.Uri.file(path.join(root, relativePath)));
            return true;
        }
        catch {
            return false;
        }
    }
    async readJson(absolutePath) {
        const data = await vscode.workspace.fs.readFile(vscode.Uri.file(absolutePath));
        return JSON.parse(Buffer.from(data).toString('utf-8'));
    }
    async prepareInvocation(options, _token) {
        return {
            invocationMessage: `Running tests: ${options.input.pattern ?? options.input.file ?? 'all'}`,
        };
    }
}
exports.TestRunnerTool = TestRunnerTool;
//# sourceMappingURL=testRunnerTool.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runCommand = runCommand;
const node_child_process_1 = require("node:child_process");
const dangerousCommandCheck_js_1 = require("../../tools/dangerousCommandCheck.js");
async function runCommand(command, cwd) {
    const blocked = (0, dangerousCommandCheck_js_1.isDangerous)(command);
    if (blocked) {
        return {
            command,
            result: 'fail',
            output: `BLOCKED: Command rejected by safety filter: ${command}`,
        };
    }
    return new Promise((resolve) => {
        const proc = (0, node_child_process_1.spawn)('sh', ['-lc', command], { cwd });
        let stdout = '';
        let stderr = '';
        proc.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
        proc.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
        proc.on('close', (code) => {
            clearTimeout(timer);
            const exitCode = code ?? 1;
            const output = [
                `$ ${command}`,
                `Exit code: ${exitCode}`,
                stdout.trim() ? `stdout:\n${stdout.trim()}` : '',
                stderr.trim() ? `stderr:\n${stderr.trim()}` : '',
            ].filter(Boolean).join('\n');
            resolve({ command, result: exitCode === 0 ? 'pass' : 'fail', output });
        });
        proc.on('error', (err) => {
            clearTimeout(timer);
            resolve({ command, result: 'fail', output: err.message || 'Command failed' });
        });
        const timer = setTimeout(() => {
            proc.kill('SIGTERM');
            resolve({ command, result: 'fail', output: 'Command timed out' });
        }, 120_000);
    });
}
//# sourceMappingURL=commands.js.map
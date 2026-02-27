import { spawn } from 'node:child_process';
import { isDangerous } from '../../tools/dangerousCommandCheck.js';

export async function runCommand(command: string, cwd: string): Promise<{ command: string; result: 'pass' | 'fail'; output: string }> {
  const blocked = isDangerous(command);
  if (blocked) {
    return {
      command,
      result: 'fail',
      output: `BLOCKED: Command rejected by safety filter: ${command}`,
    };
  }

  return new Promise((resolve) => {
    const proc = spawn('sh', ['-lc', command], { cwd });
    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString(); });
    proc.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });

    proc.on('close', (code: number | null) => {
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

    proc.on('error', (err: Error) => {
      clearTimeout(timer);
      resolve({ command, result: 'fail', output: err.message || 'Command failed' });
    });

    const timer = setTimeout(() => {
      proc.kill('SIGTERM');
      resolve({ command, result: 'fail', output: 'Command timed out' });
    }, 120_000);
  });
}

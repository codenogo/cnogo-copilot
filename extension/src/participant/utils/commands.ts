import { spawnSync } from 'node:child_process';

export async function runCommand(command: string, cwd: string): Promise<{ command: string; result: 'pass' | 'fail'; output: string }> {
  const proc = spawnSync('sh', ['-lc', command], {
    cwd,
    encoding: 'utf-8',
    timeout: 120_000,
  });

  const exitCode = proc.status ?? (proc.error ? 1 : 0);
  const output = [
    `$ ${command}`,
    `Exit code: ${exitCode}`,
    proc.stdout?.trim() ? `stdout:\n${proc.stdout.trim()}` : '',
    proc.stderr?.trim() ? `stderr:\n${proc.stderr.trim()}` : '',
    proc.error ? `error: ${proc.error.message}` : '',
  ].filter(Boolean).join('\n');

  return {
    command,
    result: exitCode === 0 ? 'pass' : 'fail',
    output,
  };
}

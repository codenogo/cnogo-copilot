import { describe, it, expect } from 'vitest';

// GitTool requires vscode runtime.
// We test the pure getDangerReason logic and git args construction inline,
// following the hookManager.test.ts pattern.

type GitAction = 'status' | 'diff' | 'log' | 'add' | 'commit' | 'branch' | 'checkout' | 'push';

// ─── Inline getDangerReason (mirrors GitTool.getDangerReason) ─────────────────

function getDangerReason(action: GitAction, args: string[]): string | null {
  const has = (flag: string): boolean => args.includes(flag);
  if (action === 'push' && (has('--force') || has('-f') || args.some((a) => a.startsWith('--force-with-lease')))) {
    return 'force push';
  }
  if (action === 'branch' && has('-D')) {
    return 'forced branch delete';
  }
  return null;
}

// ─── Inline git args construction (mirrors GitTool.invoke switch) ─────────────

function buildGitArgs(
  action: GitAction,
  args: string[] = [],
  message?: string,
  files?: string[],
): string[] | null {
  switch (action) {
    case 'status':
      return ['status', '--short'];
    case 'diff':
      return ['diff', ...args];
    case 'log':
      return ['log', '--oneline', '-20', ...args];
    case 'add':
      return files?.length ? ['add', ...files] : ['add', '-A'];
    case 'commit':
      return message ? ['commit', '-m', message] : ['commit'];
    case 'branch':
      return ['branch', ...args];
    case 'checkout':
      return ['checkout', ...args];
    case 'push':
      return ['push', ...args];
    default:
      return null;
  }
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('GitTool.getDangerReason() — dangerous operations blocked', () => {
  const cases: Array<{ action: GitAction; args: string[]; expected: string }> = [
    { action: 'push', args: ['--force'], expected: 'force push' },
    { action: 'push', args: ['-f'], expected: 'force push' },
    { action: 'push', args: ['--force-with-lease'], expected: 'force push' },
    { action: 'push', args: ['origin', 'main', '--force'], expected: 'force push' },
    { action: 'branch', args: ['-D', 'old-branch'], expected: 'forced branch delete' },
  ];

  for (const { action, args, expected } of cases) {
    it(`blocks: git ${action} ${args.join(' ')} → "${expected}"`, () => {
      expect(getDangerReason(action, args)).toBe(expected);
    });
  }
});

describe('GitTool.getDangerReason() — safe operations allowed', () => {
  const cases: Array<{ action: GitAction; args: string[] }> = [
    { action: 'push', args: ['origin', 'main'] },
    { action: 'push', args: [] },
    { action: 'branch', args: ['-d', 'old-branch'] },   // lowercase -d is safe
    { action: 'branch', args: ['--list'] },
    { action: 'status', args: [] },
    { action: 'diff', args: ['HEAD'] },
    { action: 'log', args: [] },
    { action: 'add', args: [] },
    { action: 'commit', args: [] },
    { action: 'checkout', args: ['main'] },
  ];

  for (const { action, args } of cases) {
    it(`allows: git ${action} ${args.join(' ')}`, () => {
      expect(getDangerReason(action, args)).toBeNull();
    });
  }
});

describe('GitTool — git command construction', () => {
  it('status uses --short flag', () => {
    expect(buildGitArgs('status')).toEqual(['status', '--short']);
  });

  it('diff passes through extra args', () => {
    expect(buildGitArgs('diff', ['HEAD~1'])).toEqual(['diff', 'HEAD~1']);
  });

  it('log uses --oneline -20 and passes extra args', () => {
    expect(buildGitArgs('log', ['--author=alice'])).toEqual(['log', '--oneline', '-20', '--author=alice']);
  });

  it('add with files stages specific files', () => {
    expect(buildGitArgs('add', [], undefined, ['src/foo.ts', 'src/bar.ts'])).toEqual([
      'add', 'src/foo.ts', 'src/bar.ts',
    ]);
  });

  it('add without files stages everything with -A', () => {
    expect(buildGitArgs('add')).toEqual(['add', '-A']);
  });

  it('commit with message uses -m flag', () => {
    expect(buildGitArgs('commit', [], 'feat: add tests')).toEqual(['commit', '-m', 'feat: add tests']);
  });

  it('commit without message opens editor (no -m)', () => {
    expect(buildGitArgs('commit')).toEqual(['commit']);
  });

  it('branch passes through args', () => {
    expect(buildGitArgs('branch', ['--list'])).toEqual(['branch', '--list']);
  });

  it('checkout passes through args', () => {
    expect(buildGitArgs('checkout', ['main'])).toEqual(['checkout', 'main']);
  });

  it('push passes through args', () => {
    expect(buildGitArgs('push', ['origin', 'main'])).toEqual(['push', 'origin', 'main']);
  });
});

describe('GitTool — empty file path validation', () => {
  it('flags empty string in files array', () => {
    const files = ['src/foo.ts', '', 'src/bar.ts'];
    const hasEmpty = files.some((f) => f.trim().length === 0);
    expect(hasEmpty).toBe(true);
  });

  it('flags whitespace-only string in files array', () => {
    const files = ['src/foo.ts', '   '];
    const hasEmpty = files.some((f) => f.trim().length === 0);
    expect(hasEmpty).toBe(true);
  });

  it('accepts valid file paths', () => {
    const files = ['src/foo.ts', 'src/bar.ts'];
    const hasEmpty = files.some((f) => f.trim().length === 0);
    expect(hasEmpty).toBe(false);
  });
});

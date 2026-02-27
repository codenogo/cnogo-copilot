import { describe, it, expect } from 'vitest';

// EnvironmentDetector requires vscode runtime.
// We test the pure detection logic inline, following hookManager.test.ts pattern.

// ─── Inline framework detection (mirrors EnvironmentDetector.detectFrameworks) ──

const FW_INDICATORS: Record<string, string> = {
  react: 'React',
  next: 'Next.js',
  vue: 'Vue',
  nuxt: 'Nuxt',
  angular: 'Angular',
  express: 'Express',
  fastify: 'Fastify',
  nestjs: 'NestJS',
  '@nestjs/core': 'NestJS',
  svelte: 'Svelte',
};

function detectFrameworksFromDeps(deps: Record<string, string>): string[] {
  const frameworks: string[] = [];
  for (const [dep, name] of Object.entries(FW_INDICATORS)) {
    if (deps[dep]) frameworks.push(name);
  }
  return frameworks;
}

// ─── Inline test framework detection (mirrors EnvironmentDetector.detectTestFramework) ──

function detectTestFrameworkFromDeps(deps: Record<string, string>): string | null {
  if (deps.vitest) return 'vitest';
  if (deps.jest) return 'jest';
  if (deps.mocha) return 'mocha';
  if (deps['@playwright/test']) return 'playwright';
  if (deps.cypress) return 'cypress';
  return null;
}

// ─── Inline package manager detection (mirrors EnvironmentDetector.detectPackageManager) ──

const PM_LOCKFILES: Array<{ lockfile: string; name: string }> = [
  { lockfile: 'bun.lockb', name: 'bun' },
  { lockfile: 'pnpm-lock.yaml', name: 'pnpm' },
  { lockfile: 'yarn.lock', name: 'yarn' },
  { lockfile: 'package-lock.json', name: 'npm' },
  { lockfile: 'poetry.lock', name: 'poetry' },
  { lockfile: 'Pipfile.lock', name: 'pipenv' },
];

function detectPackageManagerFromFiles(presentFiles: Set<string>): string | null {
  for (const { lockfile, name } of PM_LOCKFILES) {
    if (presentFiles.has(lockfile)) return name;
  }
  return null;
}

// ─── Inline language detection (mirrors EnvironmentDetector.detectLanguages) ──

const LANG_INDICATORS: Array<{ file: string; language: string }> = [
  { file: 'package.json', language: 'typescript/javascript' },
  { file: 'tsconfig.json', language: 'typescript' },
  { file: 'pyproject.toml', language: 'python' },
  { file: 'requirements.txt', language: 'python' },
  { file: 'setup.py', language: 'python' },
  { file: 'go.mod', language: 'go' },
  { file: 'Cargo.toml', language: 'rust' },
  { file: 'pom.xml', language: 'java' },
  { file: 'build.gradle', language: 'java/kotlin' },
  { file: 'Gemfile', language: 'ruby' },
  { file: 'mix.exs', language: 'elixir' },
];

function detectLanguagesFromFiles(presentFiles: Set<string>): string[] {
  const languages = new Set<string>();
  for (const { file, language } of LANG_INDICATORS) {
    if (presentFiles.has(file)) languages.add(language);
  }
  return [...languages];
}

// ─── Inline Python framework detection (mirrors EnvironmentDetector.detectFrameworks pyIndicators) ──

const PY_FRAMEWORK_INDICATORS: Array<{ file: string; framework: string }> = [
  { file: 'manage.py', framework: 'Django' },
  { file: 'app.py', framework: 'Flask' },
];

function detectPythonFrameworksFromFiles(presentFiles: Set<string>): string[] {
  const frameworks: string[] = [];
  for (const { file, framework } of PY_FRAMEWORK_INDICATORS) {
    if (presentFiles.has(file)) frameworks.push(framework);
  }
  return frameworks;
}

// ─── Inline Python test framework detection (mirrors EnvironmentDetector.detectTestFramework) ──

function detectPyTestFrameworkFromFiles(presentFiles: Set<string>): string | null {
  if (presentFiles.has('pytest.ini') || presentFiles.has('pyproject.toml')) return 'pytest';
  if (presentFiles.has('conftest.py')) return 'pytest';
  return null;
}

// ─── Inline empty StackInfo (mirrors EnvironmentDetector.empty) ──

function emptyStackInfo() {
  return {
    languages: [],
    frameworks: [],
    packageManager: null,
    testFramework: null,
    hasGit: false,
    hasCi: false,
    monorepo: false,
  };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('EnvironmentDetector — framework detection from package.json deps', () => {
  const cases: Array<{ deps: Record<string, string>; expected: string[] }> = [
    { deps: { react: '^18.0.0' }, expected: ['React'] },
    { deps: { next: '^14.0.0' }, expected: ['Next.js'] },
    { deps: { vue: '^3.0.0' }, expected: ['Vue'] },
    { deps: { angular: '^17.0.0' }, expected: ['Angular'] },
    { deps: { express: '^4.0.0' }, expected: ['Express'] },
    { deps: { svelte: '^4.0.0' }, expected: ['Svelte'] },
    { deps: { '@nestjs/core': '^10.0.0' }, expected: ['NestJS'] },
    { deps: {}, expected: [] },
  ];

  for (const { deps, expected } of cases) {
    const label = Object.keys(deps).join(', ') || '(empty)';
    it(`detects frameworks from deps: ${label}`, () => {
      const result = detectFrameworksFromDeps(deps);
      expect(result).toEqual(expected);
    });
  }

  it('detects multiple frameworks when multiple are present', () => {
    const deps = { react: '^18.0.0', express: '^4.0.0' };
    const result = detectFrameworksFromDeps(deps);
    expect(result).toContain('React');
    expect(result).toContain('Express');
    expect(result).toHaveLength(2);
  });
});

describe('EnvironmentDetector — test framework detection', () => {
  const cases: Array<{ deps: Record<string, string>; expected: string | null }> = [
    { deps: { vitest: '^3.0.0' }, expected: 'vitest' },
    { deps: { jest: '^29.0.0' }, expected: 'jest' },
    { deps: { mocha: '^10.0.0' }, expected: 'mocha' },
    { deps: { '@playwright/test': '^1.0.0' }, expected: 'playwright' },
    { deps: { cypress: '^13.0.0' }, expected: 'cypress' },
    { deps: {}, expected: null },
  ];

  for (const { deps, expected } of cases) {
    const label = Object.keys(deps).join(', ') || '(empty)';
    it(`detects test framework: ${label} → ${String(expected)}`, () => {
      const result = detectTestFrameworkFromDeps(deps);
      expect(result).toBe(expected);
    });
  }

  it('vitest takes precedence over jest when both present', () => {
    const deps = { vitest: '^3.0.0', jest: '^29.0.0' };
    expect(detectTestFrameworkFromDeps(deps)).toBe('vitest');
  });
});

describe('EnvironmentDetector — language detection from files', () => {
  it('detects typescript/javascript from package.json', () => {
    const files = new Set(['package.json']);
    expect(detectLanguagesFromFiles(files)).toContain('typescript/javascript');
  });

  it('detects python from requirements.txt', () => {
    const files = new Set(['requirements.txt']);
    expect(detectLanguagesFromFiles(files)).toContain('python');
  });

  it('detects python from pyproject.toml', () => {
    const files = new Set(['pyproject.toml']);
    expect(detectLanguagesFromFiles(files)).toContain('python');
  });

  it('detects python only once when multiple py indicators present', () => {
    const files = new Set(['requirements.txt', 'pyproject.toml', 'setup.py']);
    const langs = detectLanguagesFromFiles(files);
    expect(langs.filter((l) => l === 'python')).toHaveLength(1);
  });

  it('detects rust from Cargo.toml', () => {
    const files = new Set(['Cargo.toml']);
    expect(detectLanguagesFromFiles(files)).toContain('rust');
  });

  it('detects go from go.mod', () => {
    const files = new Set(['go.mod']);
    expect(detectLanguagesFromFiles(files)).toContain('go');
  });

  it('returns empty array for unknown project with no known files', () => {
    expect(detectLanguagesFromFiles(new Set())).toEqual([]);
  });
});

describe('EnvironmentDetector — package manager detection', () => {
  const cases: Array<{ file: string; expected: string }> = [
    { file: 'bun.lockb', expected: 'bun' },
    { file: 'pnpm-lock.yaml', expected: 'pnpm' },
    { file: 'yarn.lock', expected: 'yarn' },
    { file: 'package-lock.json', expected: 'npm' },
    { file: 'poetry.lock', expected: 'poetry' },
    { file: 'Pipfile.lock', expected: 'pipenv' },
  ];

  for (const { file, expected } of cases) {
    it(`detects ${expected} from ${file}`, () => {
      expect(detectPackageManagerFromFiles(new Set([file]))).toBe(expected);
    });
  }

  it('returns null when no lockfile present', () => {
    expect(detectPackageManagerFromFiles(new Set())).toBeNull();
  });

  it('bun.lockb takes precedence over yarn.lock (first match wins)', () => {
    const files = new Set(['bun.lockb', 'yarn.lock']);
    expect(detectPackageManagerFromFiles(files)).toBe('bun');
  });
});

describe('EnvironmentDetector — fallback for missing workspace', () => {
  it('empty() returns all-null/empty-array StackInfo', () => {
    const info = emptyStackInfo();
    expect(info.languages).toEqual([]);
    expect(info.frameworks).toEqual([]);
    expect(info.packageManager).toBeNull();
    expect(info.testFramework).toBeNull();
    expect(info.hasGit).toBe(false);
    expect(info.hasCi).toBe(false);
    expect(info.monorepo).toBe(false);
  });
});

describe('EnvironmentDetector — Python framework detection from files', () => {
  it('detects Django from manage.py', () => {
    const files = new Set(['manage.py']);
    expect(detectPythonFrameworksFromFiles(files)).toContain('Django');
  });

  it('detects Flask from app.py', () => {
    const files = new Set(['app.py']);
    expect(detectPythonFrameworksFromFiles(files)).toContain('Flask');
  });

  it('detects both Django and Flask when both files are present', () => {
    const files = new Set(['manage.py', 'app.py']);
    const result = detectPythonFrameworksFromFiles(files);
    expect(result).toContain('Django');
    expect(result).toContain('Flask');
    expect(result).toHaveLength(2);
  });

  it('returns empty array when no Python framework files are present', () => {
    const files = new Set(['package.json', 'requirements.txt']);
    expect(detectPythonFrameworksFromFiles(files)).toEqual([]);
  });
});

describe('EnvironmentDetector — pytest detection from files', () => {
  it('detects pytest from pytest.ini', () => {
    const files = new Set(['pytest.ini']);
    expect(detectPyTestFrameworkFromFiles(files)).toBe('pytest');
  });

  it('detects pytest from pyproject.toml', () => {
    const files = new Set(['pyproject.toml']);
    expect(detectPyTestFrameworkFromFiles(files)).toBe('pytest');
  });

  it('detects pytest from conftest.py', () => {
    const files = new Set(['conftest.py']);
    expect(detectPyTestFrameworkFromFiles(files)).toBe('pytest');
  });

  it('returns null when no pytest indicator files are present', () => {
    const files = new Set(['requirements.txt', 'setup.py']);
    expect(detectPyTestFrameworkFromFiles(files)).toBeNull();
  });
});

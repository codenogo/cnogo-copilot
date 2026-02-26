import * as vscode from 'vscode';
import * as path from 'path';

interface StackInfo {
  languages: string[];
  frameworks: string[];
  packageManager: string | null;
  testFramework: string | null;
  hasGit: boolean;
  hasCi: boolean;
  monorepo: boolean;
}

/**
 * Auto-detects the project stack and environment.
 * Used to provide context-aware defaults and suggestions.
 */
export class EnvironmentDetector {
  async detect(): Promise<StackInfo> {
    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!workspaceRoot) {
      return this.empty();
    }

    const [languages, frameworks, packageManager, testFramework, hasGit, hasCi, monorepo] = await Promise.all([
      this.detectLanguages(workspaceRoot),
      this.detectFrameworks(workspaceRoot),
      this.detectPackageManager(workspaceRoot),
      this.detectTestFramework(workspaceRoot),
      this.fileExists(workspaceRoot, '.git'),
      this.detectCi(workspaceRoot),
      this.detectMonorepo(workspaceRoot),
    ]);

    return { languages, frameworks, packageManager, testFramework, hasGit, hasCi, monorepo };
  }

  private empty(): StackInfo {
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

  private async detectLanguages(root: string): Promise<string[]> {
    const indicators: Array<{ file: string; language: string }> = [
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

    const languages = new Set<string>();
    for (const { file, language } of indicators) {
      if (await this.fileExists(root, file)) {
        languages.add(language);
      }
    }
    return [...languages];
  }

  private async detectFrameworks(root: string): Promise<string[]> {
    const frameworks: string[] = [];

    // Check package.json for JS/TS frameworks
    try {
      const uri = vscode.Uri.file(path.join(root, 'package.json'));
      const data = await vscode.workspace.fs.readFile(uri);
      const pkg = JSON.parse(Buffer.from(data).toString('utf-8'));
      const allDeps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };

      const fwIndicators: Record<string, string> = {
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

      for (const [dep, name] of Object.entries(fwIndicators)) {
        if (allDeps[dep]) frameworks.push(name);
      }
    } catch {
      // No package.json
    }

    // Python frameworks
    const pyIndicators: Array<{ file: string; framework: string }> = [
      { file: 'manage.py', framework: 'Django' },
      { file: 'app.py', framework: 'Flask' },
    ];
    for (const { file, framework } of pyIndicators) {
      if (await this.fileExists(root, file)) {
        frameworks.push(framework);
      }
    }

    return frameworks;
  }

  private async detectPackageManager(root: string): Promise<string | null> {
    const managers: Array<{ lockfile: string; name: string }> = [
      { lockfile: 'bun.lockb', name: 'bun' },
      { lockfile: 'pnpm-lock.yaml', name: 'pnpm' },
      { lockfile: 'yarn.lock', name: 'yarn' },
      { lockfile: 'package-lock.json', name: 'npm' },
      { lockfile: 'poetry.lock', name: 'poetry' },
      { lockfile: 'Pipfile.lock', name: 'pipenv' },
    ];

    for (const { lockfile, name } of managers) {
      if (await this.fileExists(root, lockfile)) return name;
    }
    return null;
  }

  private async detectTestFramework(root: string): Promise<string | null> {
    try {
      const uri = vscode.Uri.file(path.join(root, 'package.json'));
      const data = await vscode.workspace.fs.readFile(uri);
      const pkg = JSON.parse(Buffer.from(data).toString('utf-8'));
      const allDeps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };

      if (allDeps.vitest) return 'vitest';
      if (allDeps.jest) return 'jest';
      if (allDeps.mocha) return 'mocha';
      if (allDeps['@playwright/test']) return 'playwright';
      if (allDeps.cypress) return 'cypress';
    } catch {
      // No package.json
    }

    if (await this.fileExists(root, 'pytest.ini') || await this.fileExists(root, 'pyproject.toml')) {
      return 'pytest';
    }

    return null;
  }

  private async detectCi(root: string): Promise<boolean> {
    const ciPaths = ['.github/workflows', '.gitlab-ci.yml', 'Jenkinsfile', '.circleci', '.travis.yml'];
    for (const p of ciPaths) {
      if (await this.fileExists(root, p)) return true;
    }
    return false;
  }

  private async detectMonorepo(root: string): Promise<boolean> {
    const indicators = ['lerna.json', 'nx.json', 'turbo.json', 'pnpm-workspace.yaml'];
    for (const f of indicators) {
      if (await this.fileExists(root, f)) return true;
    }

    // Check for workspaces in package.json
    try {
      const uri = vscode.Uri.file(path.join(root, 'package.json'));
      const data = await vscode.workspace.fs.readFile(uri);
      const pkg = JSON.parse(Buffer.from(data).toString('utf-8'));
      if (pkg.workspaces) return true;
    } catch {
      // No package.json
    }

    return false;
  }

  private async fileExists(root: string, relativePath: string): Promise<boolean> {
    try {
      await vscode.workspace.fs.stat(vscode.Uri.file(path.join(root, relativePath)));
      return true;
    } catch {
      return false;
    }
  }
}

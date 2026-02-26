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
exports.EnvironmentDetector = void 0;
const vscode = __importStar(require("vscode"));
const path = __importStar(require("path"));
/**
 * Auto-detects the project stack and environment.
 * Used to provide context-aware defaults and suggestions.
 */
class EnvironmentDetector {
    async detect() {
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
    empty() {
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
    async detectLanguages(root) {
        const indicators = [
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
        const languages = new Set();
        for (const { file, language } of indicators) {
            if (await this.fileExists(root, file)) {
                languages.add(language);
            }
        }
        return [...languages];
    }
    async detectFrameworks(root) {
        const frameworks = [];
        // Check package.json for JS/TS frameworks
        try {
            const uri = vscode.Uri.file(path.join(root, 'package.json'));
            const data = await vscode.workspace.fs.readFile(uri);
            const pkg = JSON.parse(Buffer.from(data).toString('utf-8'));
            const allDeps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
            const fwIndicators = {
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
                if (allDeps[dep])
                    frameworks.push(name);
            }
        }
        catch {
            // No package.json
        }
        // Python frameworks
        const pyIndicators = [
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
    async detectPackageManager(root) {
        const managers = [
            { lockfile: 'bun.lockb', name: 'bun' },
            { lockfile: 'pnpm-lock.yaml', name: 'pnpm' },
            { lockfile: 'yarn.lock', name: 'yarn' },
            { lockfile: 'package-lock.json', name: 'npm' },
            { lockfile: 'poetry.lock', name: 'poetry' },
            { lockfile: 'Pipfile.lock', name: 'pipenv' },
        ];
        for (const { lockfile, name } of managers) {
            if (await this.fileExists(root, lockfile))
                return name;
        }
        return null;
    }
    async detectTestFramework(root) {
        try {
            const uri = vscode.Uri.file(path.join(root, 'package.json'));
            const data = await vscode.workspace.fs.readFile(uri);
            const pkg = JSON.parse(Buffer.from(data).toString('utf-8'));
            const allDeps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
            if (allDeps.vitest)
                return 'vitest';
            if (allDeps.jest)
                return 'jest';
            if (allDeps.mocha)
                return 'mocha';
            if (allDeps['@playwright/test'])
                return 'playwright';
            if (allDeps.cypress)
                return 'cypress';
        }
        catch {
            // No package.json
        }
        if (await this.fileExists(root, 'pytest.ini') || await this.fileExists(root, 'pyproject.toml')) {
            return 'pytest';
        }
        return null;
    }
    async detectCi(root) {
        const ciPaths = ['.github/workflows', '.gitlab-ci.yml', 'Jenkinsfile', '.circleci', '.travis.yml'];
        for (const p of ciPaths) {
            if (await this.fileExists(root, p))
                return true;
        }
        return false;
    }
    async detectMonorepo(root) {
        const indicators = ['lerna.json', 'nx.json', 'turbo.json', 'pnpm-workspace.yaml'];
        for (const f of indicators) {
            if (await this.fileExists(root, f))
                return true;
        }
        // Check for workspaces in package.json
        try {
            const uri = vscode.Uri.file(path.join(root, 'package.json'));
            const data = await vscode.workspace.fs.readFile(uri);
            const pkg = JSON.parse(Buffer.from(data).toString('utf-8'));
            if (pkg.workspaces)
                return true;
        }
        catch {
            // No package.json
        }
        return false;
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
}
exports.EnvironmentDetector = EnvironmentDetector;
//# sourceMappingURL=environmentDetector.js.map
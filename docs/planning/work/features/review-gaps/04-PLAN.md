# Plan 04: Add test coverage for 6 untested modules, enable E2E suite, fix Python exception handlers, and fill PROJECT.md

## Goal
Add test coverage for 6 untested modules, enable E2E suite, fix Python exception handlers, and fill PROJECT.md

## Tasks

### Task 1: Add unit tests for terminalTool, workflowConfigLoader, and artifactManager
**Files:** `tests/unit/terminalTool.test.ts`, `tests/unit/workflowConfigLoader.test.ts`, `tests/unit/artifactManager.test.ts`
**Action:**
Write unit tests following existing project patterns (hand-rolled mocks, vitest globals, .js imports). Test core logic that can run without VS Code runtime: isDangerous patterns, config merge, artifact path validation.

**Micro-steps:**
- Create terminalTool.test.ts: test isDangerous() patterns (dangerous blocked, safe allowed), test command execution timeout, test BLOCKED response format
- Create workflowConfigLoader.test.ts: test defaults, test merge precedence (defaults < file < vscode), test undefined skipping in merge, test missing workspace fallback
- Create artifactManager.test.ts: test read/write round-trip, test path traversal rejection, test schema validation on write, test invalid JSON handling
- Follow existing patterns: hand-rolled mocks, ES module imports with .js extension, data-driven test naming
- Run all tests to confirm GREEN

**TDD:**
- required: `true`
- failingVerify:
  - `npm test --silent -- --reporter=verbose tests/unit/terminalTool.test.ts tests/unit/workflowConfigLoader.test.ts tests/unit/artifactManager.test.ts`
- passingVerify:
  - `npm test --silent -- --reporter=verbose tests/unit/terminalTool.test.ts tests/unit/workflowConfigLoader.test.ts tests/unit/artifactManager.test.ts`

**Verify:**
```bash
npm test --silent
```

**Done when:** [Observable outcome]

### Task 2: Add unit tests for environmentDetector and gitTool, fix Python exception handlers
**Files:** `tests/unit/environmentDetector.test.ts`, `tests/unit/gitTool.test.ts`, `scripts/memory/reconcile.py`, `scripts/memory/costs.py`
**Action:**
Write unit tests for the remaining two untested modules. Fix Python bare exception handlers in reconcile.py (3 sites) and costs.py (1 site) by narrowing to specific exception types.

**Micro-steps:**
- Create environmentDetector.test.ts: test framework detection from package.json contents, test language detection, test fallback for missing files
- Create gitTool.test.ts: test git command construction, test error handling
- In reconcile.py: replace except Exception at lines 40, 82, 114 with specific types (json.JSONDecodeError, OSError, ValueError, sqlite3.Error)
- In costs.py: replace except Exception at line 49 with except json.JSONDecodeError
- Run all tests to confirm GREEN

**TDD:**
- required: `true`
- failingVerify:
  - `npm test --silent -- --reporter=verbose tests/unit/environmentDetector.test.ts tests/unit/gitTool.test.ts`
- passingVerify:
  - `npm test --silent -- --reporter=verbose tests/unit/environmentDetector.test.ts tests/unit/gitTool.test.ts`

**Verify:**
```bash
npm test --silent
```

**Done when:** [Observable outcome]

### Task 3: Fill PROJECT.md with real metadata and enable E2E test suite
**Files:** `docs/planning/PROJECT.md`, `tests/e2e/workflowE2E.test.ts`
**Action:**
Fill PROJECT.md with real cnogo Copilot metadata (not template placeholders). Enable E2E tests that can run without VS Code extension host — likely workspace init, artifact CRUD, and memory lifecycle tests. Tests requiring VS Code chat API remain as todo.

**Micro-steps:**
- Fill PROJECT.md: project name (cnogo Copilot), vision, constraints, architecture diagram, tech stack (TypeScript, VS Code Extension API, SQLite, Python), patterns, testing strategy, key decisions
- Review each of the 13 todo E2E tests in workflowE2E.test.ts
- Implement the tests that can run without VS Code runtime (workspace init, artifact creation, memory operations)
- Keep tests that require VS Code runtime as todo with clear comments explaining why
- Run full test suite

**TDD:**
- required: `true`
- failingVerify:
  - `npm test --silent -- --reporter=verbose tests/e2e/workflowE2E.test.ts`
- passingVerify:
  - `npm test --silent`

**Verify:**
```bash
npm test --silent
```

**Done when:** [Observable outcome]

## Verification

After all tasks:
```bash
npm test --silent
cd extension && npx tsc --noEmit
```

## Commit Message
```
test(coverage): add tests for 6 untested modules, enable E2E, fix Python exceptions, fill PROJECT.md
```

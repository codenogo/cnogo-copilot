# Feature: Review Gaps — Baseline Quality Hardening

Closes all gaps from the baseline review (scored 10/14 WARN) to reach Pass threshold (>=11/14).

## Decisions

### 1. Shell Execution: Stronger Denylist

Keep `sh -c` execution model but harden `isDangerous()` in `terminalTool.ts`:
- Expand denylist patterns beyond the current 7
- Add allowlist prefixes for known-safe commands (npm, git, python3, npx, tsc, vitest)
- `commandRouter.ts` trusted path (WORKFLOW.json commands) stays unchanged

### 2. Execution Order: Decompose First, Then Parallel

Split the two oversized files first (enables testability):
- `engine.ts` (1,429 LOC) -> extract CRUD, sync, reconcile, graph into separate modules
- `commandRouter.ts` (1,051 LOC) -> extract per-command handlers into individual files

Then tackle remaining gaps in parallel:
- Type safety (config loader, any casts, artifact read validation)
- Test coverage (6 untested modules + E2E enablement)
- Shell hardening (denylist expansion)
- Python fixes (narrow exception handlers)

### 3. Scope Includes PROJECT.md and E2E

- Fill `docs/planning/PROJECT.md` with real cnogo Copilot metadata
- Enable all 13 skipped E2E tests in `tests/e2e/workflowE2E.test.ts`

### 4. Type Safety: Eliminate Record<string, any>

- Replace `Record<string, any>` in `workflowConfigLoader.ts` with typed `WorkflowConfig` interface
- Remove all 14 `any` casts across the codebase
- Add schema validation on `artifactManager.ts` read path (currently only validates on write)

### 5. Test Coverage: 6 Untested Modules

Add unit tests in `tests/unit/` for:
- `commandRouter.ts` — command routing, argument parsing, memory integration
- `terminalTool.ts` — isDangerous() patterns, command execution
- `artifactManager.ts` — read/write/validate, path traversal protection
- `workflowConfigLoader.ts` — merge logic, defaults, VS Code overrides
- `gitTool.ts` — git command execution
- `environmentDetector.ts` — framework/runtime detection

### 6. Python: Narrow Exception Handlers

- `scripts/memory/reconcile.py` lines 40, 82, 114: replace `except Exception:` with specific types
- `scripts/memory/costs.py` line 49: catch `json.JSONDecodeError` only

## Constraints

- Extension source stays in `extension/src/`, tests in root `tests/`
- Memory package remains stdlib-only
- 800 LOC max file invariant (with documented exceptions)
- TypeScript strict mode stays on
- All 83 existing tests must keep passing

## Target Score

Current: 10/14 (WARN) -> Target: 12+/14 (PASS)

| Axis | Current | Target | How |
|------|---------|--------|-----|
| Security | 1 | 2 | Stronger denylist + allowlist |
| Maintainability | 1 | 2 | Decompose engine.ts + commandRouter.ts, type config |
| Test Coverage | 1 | 2 | 6 new test suites + E2E enablement |

# Review: review-gaps

**Timestamp:** 2026-02-27T11:45:00Z
**Branch:** `feature/review-gaps`
**Feature:** review-gaps

## Verdict: PASS (11/14)

| Axis | Score | Note |
|------|-------|------|
| Correctness | 2 | Logic verified correct. Handler lifecycles properly complete sessions. CAS confirmed. |
| Security | 1 | commands.ts missing output cap, SIGKILL fallback, cwd validation. Backtick pattern gap. |
| Contract Compliance | 2 | All artifacts present. Lifecycle correct. No scope violations. |
| Performance | 2 | No hot-path issues. Bounded operations. |
| Maintainability | 1 | engine.ts (1534 lines), teamHandler.ts (1032 lines) exceed 800-line limit. |
| Test Coverage | 1 | 299 tests passing. I/O paths untestable without vscode electron runtime. |
| Scope Discipline | 2 | All 16 commits scoped to feature. No drive-by edits. |

**Total**: 11/14 -- No 0 in Correctness/Security/Contract Compliance.

---

## Stage 1: Spec Compliance -- PASS

- Changes match plan goals (plans 05-07): type safety, test coverage, security hardening
- All artifacts present (CONTEXT.json/md, 05-07 PLANs)
- No out-of-scope modifications
- Diff size proportional to task complexity (6953+/1772- across 37 files, 16 commits)

## Stage 2: Code Quality -- WARN (non-blocking)

### Concerns (score = 1)

**Security** -- `extension/src/participant/utils/commands.ts`:
- No output cap on stdout/stderr (terminalTool has 1MB; commands.ts does not)
- No SIGKILL fallback after SIGTERM timeout -- zombie process risk
- No cwd validation -- path passed directly to spawn

**Maintainability** -- Large files:
- `extension/src/memory/core/engine.ts`: 1534 lines (max 800)
- `extension/src/participant/handlers/teamHandler.ts`: 1032 lines (max 800)

**Test Coverage** -- I/O gap:
- Handler/participant tests require VS Code electron runtime
- Pure logic coverage is strong (299 tests, 21 files)

### Verified Correct (false positives dismissed)

| Agent Claim | Verdict | Reason |
|------------|---------|--------|
| discussHandler plannerSession leak | FALSE | Session completed in both try/catch before artifact write |
| planHandler plannerSession leak | FALSE | Same structure as discussHandler |
| teamHandler completeRun leak (line 355) | FALSE | Returns before run creation |
| teamHandler completeRun leak (line 503) | FALSE | finally block handles it |
| artifactManager dot-traversal | FALSE | `..` explicitly checked at line 163 |
| engine.ts claim() non-atomic | FALSE | claimOpen() uses `WHERE state='open'` CAS |

### Security Findings

| Severity | File | Description |
|----------|------|-------------|
| MEDIUM | commands.ts:19 | No output cap on stdout/stderr accumulation |
| MEDIUM | commands.ts:40 | No SIGKILL fallback after SIGTERM |
| MEDIUM | commands.ts:15 | No cwd validation for spawn |
| LOW | dangerousCommandCheck.ts:17 | Missing backtick command substitution pattern |
| LOW | sessionService.ts | Branch names not validated for git injection |
| LOW | researchHandler.ts:27 | File ops lack try-catch |

---

## Automated Checks

| Check | Result |
|-------|--------|
| tsc --noEmit | PASS (0 errors) |
| npm test (root) | PASS (299 passed, 8 todo, 21 test files) |
| ESLint | PASS |
| `as any` in src/ | 0 matches |
| `Record<string, any>` in src/ | 0 matches |
| `@ts-ignore` in src/ | 0 matches |
| `spawnSync` in participant/ | 0 matches |
| Invariants | 0 fail / 79 warn (all in extension/out/ compiled output) |

## Per-Package Results

### cnogo-copilot (`.`)
- test: **pass** (`npm test --silent`)

### extension (`extension`)
- lint: **pass** (`npm run -s lint`)
- typecheck: **pass** (`npx tsc --noEmit`)
- test: **skipped** (requires VS Code electron runtime -- not a real failure)

## Evidence

- 4 parallel deep-review agents covered all 37 changed source files
- Manual verification of 6 critical agent findings -- 5 false positives identified and dismissed
- Invariant checker: 79 warnings (all in `extension/out/` compiled output -- line length/file size)
- No source-file invariant failures beyond known large files (engine.ts, teamHandler.ts)

## Improvements (non-blocking)

- Add output cap to `commands.ts` matching `terminalTool.ts` pattern (1MB)
- Add SIGKILL fallback timer after SIGTERM grace period
- Add backtick pattern to `isDangerous()`
- Wrap `researchHandler.ts` file operations in try-catch
- Plan decomposition of engine.ts and teamHandler.ts in future feature

## Next Actions

- **Ship**: Ready for `/ship` -- no blockers remain
- **Follow-up**: Create follow-up plan for commands.ts hardening (output cap + SIGKILL + cwd validation)
- **Future**: Decompose engine.ts and teamHandler.ts in a dedicated refactor plan

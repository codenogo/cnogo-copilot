# Plan 01: Decompose engine.ts (1429 LOC) into focused services so each module stays under 800 LOC and is independently testable

## Goal
Decompose engine.ts (1429 LOC) into focused services so each module stays under 800 LOC and is independently testable

## Tasks

### Task 1: Extract SessionService from engine.ts
**Files:** `extension/src/memory/core/sessionService.ts`, `extension/src/memory/core/engine.ts`
**Action:**
Extract all session/worktree/merge methods and git helpers from engine.ts into a new SessionService class. The service receives repo instances and a ready() callback via constructor. Engine delegates session* calls to it. Keep the same public API surface.

**Micro-steps:**
- Write failing test importing SessionService from new path
- Run test to confirm RED (module not found)
- Create sessionService.ts with: sessionSetup, sessionStatus, sessionMerge, sessionCleanup, sessionReconcile, prepareSessionWorktrees, runGit, getGitConflictFiles, isGitRepository, listKnownWorktrees, toSessionStatusView, toSessionItem
- Accept constructor(repos, workspaceRoot) injecting sessionRepo, issuesRepo, eventRepo and ready() callback
- Remove extracted methods from engine.ts, add SessionService field and delegate calls
- Run tests to confirm GREEN

**TDD:**
- required: `true`
- failingVerify:
  - `npm test --silent -- --reporter=verbose tests/unit/memoryService.test.ts`
- passingVerify:
  - `npm test --silent -- --reporter=verbose tests/unit/memoryService.test.ts`
  - `npm test --silent -- --reporter=verbose tests/integration/memoryBackend.test.ts`

**Verify:**
```bash
npm test --silent
cd extension && npx tsc --noEmit
```

**Done when:** [Observable outcome]

### Task 2: Extract SyncService from engine.ts
**Files:** `extension/src/memory/core/syncService.ts`, `extension/src/memory/core/engine.ts`
**Action:**
Extract export/import/sync methods from engine.ts into SyncService. Receives db connection, all repos, workspaceRoot, and a rebuildDerivedState callback. Engine delegates exportJsonl/importJsonl/sync calls. Public API unchanged.

**Micro-steps:**
- Write failing test importing SyncService from new path
- Run test to confirm RED
- Create syncService.ts with: exportJsonl, importJsonl, sync, collectExportRows, upsertImportedRow
- Accept constructor(db, repos, workspaceRoot, rebuildCallback) injecting all repos and rebuild hook
- Remove extracted methods from engine.ts, add SyncService field and delegate
- Run tests to confirm GREEN

**TDD:**
- required: `true`
- failingVerify:
  - `npm test --silent -- --reporter=verbose tests/unit/memoryService.test.ts`
- passingVerify:
  - `npm test --silent -- --reporter=verbose tests/unit/memoryService.test.ts`
  - `npm test --silent -- --reporter=verbose tests/integration/memoryBackend.test.ts`

**Verify:**
```bash
npm test --silent
cd extension && npx tsc --noEmit
```

**Done when:** [Observable outcome]

### Task 3: Verify engine.ts is under 800 LOC and all tests pass
**Files:** `extension/src/memory/core/engine.ts`
**Action:**
Verify the decomposition achieved the 800 LOC target. If engine.ts is still over, extract QueryService (ready/stats/stalled/checkpoint/prime) into a third file. Run full test suite to confirm no regressions.

**Micro-steps:**
- Count lines in engine.ts, sessionService.ts, syncService.ts
- Verify engine.ts <= 800 LOC
- Run full test suite
- Run TypeScript type check
- If engine.ts still > 800, extract QueryService (ready, stats, stalled, checkpoint, prime) as a third service

**TDD:**
- required: `false`
- reason: Verification task, not new behavior

**Verify:**
```bash
npm test --silent
cd extension && npx tsc --noEmit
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
refactor(memory): decompose engine.ts into SessionService and SyncService
```

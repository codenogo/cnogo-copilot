# Plan 05: Eliminate all remaining type-safety bypasses: last as-any cast, double casts, unsafe error catches, untyped memory helper, and missing interface fields

## Goal
Eliminate all remaining type-safety bypasses: last as-any cast, double casts, unsafe error catches, untyped memory helper, and missing interface fields

## Tasks

### Task 1: Fix type-safety blockers (B1-B5)
**Files:** `extension/src/orchestrator/orchestratorService.ts`, `extension/src/tools/terminalTool.ts`, `extension/src/tools/artifactTool.ts`, `extension/src/participant/utils/memoryHelper.ts`, `extension/src/types/index.ts`
**Action:**
Fix all 5 type-safety blockers. For B1: change `execute<T>(command: string, ...)` to `execute<T>(command: MemoryCommandName, ...)`. For B2: move spawn import to top-level. For B3: store setTimeout return in `timer` variable, add `clearTimeout(timer)` in close handler. For B4: update ArtifactInput interface to use ArtifactData union type. For B5: change memory() param type from string to MemoryCommandName.

**Micro-steps:**
- B1: Change orchestratorService.execute() param from string to MemoryCommandName, remove `as any` cast at line 259
- B2: Replace require('node:child_process') at line 78 of terminalTool.ts with top-level import { spawn }
- B3: Add clearTimeout(timer) in terminalTool.ts process close handler to fix race condition
- B4: Change ArtifactInput.data type from Record<string, unknown> to ArtifactData in types/index.ts, remove double cast in artifactTool.ts
- B5: Change memory() helper signature to accept MemoryCommandName instead of string, remove cast at line 20
- Run tsc --noEmit to verify no type errors introduced

**TDD:**
- required: `true`
- failingVerify:
  - `cd extension && npx tsc --noEmit`
- passingVerify:
  - `cd extension && npx tsc --noEmit`

**Verify:**
```bash
cd extension && npx tsc --noEmit
npm test --silent
```

**Done when:** [Observable outcome]

### Task 2: Fix type-safety warnings (W1, W4, W7-W10, W14)
**Files:** `extension/src/memory/core/types.ts`, `extension/src/memory/core/engine.ts`, `extension/src/memory/core/syncService.ts`, `extension/src/artifacts/artifactManager.ts`, `extension/src/config/workflowConfigLoader.ts`, `extension/src/participant/handlers/lifecycleHandlers.ts`, `extension/src/participant/handlers/teamHandler.ts`, `extension/src/tools/terminalTool.ts`, `tests/unit/workflowConfigLoader.test.ts`
**Action:**
Fix all type-safety warnings. For W1: add `includeClosed?: boolean` to ListIssuesInput and remove the 4 `as ListIssuesInput & { includeClosed: boolean }` casts. For W4/W7: use instanceof Error guard pattern. For W8: add proper return types to repo .listAll() methods or use a serialization helper. For W9: add a hasRequiredFields check. For W10: define MemoryIssueView once in types and share. For W14: change any to unknown in test file.

**Micro-steps:**
- W1: Add includeClosed?: boolean to ListIssuesInput in types.ts, remove 4 intersection-type cast hacks in engine.ts
- W4: Replace (error as Error).message with instanceof Error guard in terminalTool.ts catch block
- W7: Add console.warn logging in artifactManager.ts when validation fails on read (before returning null)
- W8: Replace 4 double casts in syncService.ts with proper Record<string, unknown> typing on repo .listAll() return
- W9: Add minimal runtime validation in workflowConfigLoader.ts merge() before the return cast
- W10: Extract shared MemoryIssueView to types/index.ts, import in lifecycleHandlers.ts and teamHandler.ts
- W14: Replace Record<string, any> with Record<string, unknown> in workflowConfigLoader.test.ts

**TDD:**
- required: `true`
- failingVerify:
  - `cd extension && npx tsc --noEmit`
- passingVerify:
  - `cd extension && npx tsc --noEmit`
  - `npm test --silent`

**Verify:**
```bash
cd extension && npx tsc --noEmit
npm test --silent
```

**Done when:** [Observable outcome]

### Task 3: Verify no any casts remain and all tests pass
**Files:** `extension/src/types/index.ts`
**Action:**
Verify there are zero remaining `as any` or `Record<string, any>` patterns in source and test files. Run full build + type check + test suite.

**Micro-steps:**
- Run grep for 'as any' across extension/src/ to confirm zero matches
- Run grep for 'Record<string, any>' across extension/src/ and tests/ to confirm zero matches
- Run full test suite
- Run type check

**TDD:**
- required: `false`
- reason: Verification-only task, no code changes

**Verify:**
```bash
cd extension && npx tsc --noEmit
npm test --silent
```

**Done when:** [Observable outcome]

## Verification

After all tasks:
```bash
cd extension && npx tsc --noEmit
npm test --silent
```

## Commit Message
```
fix(types): eliminate all remaining type-safety bypasses across codebase
```

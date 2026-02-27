# Plan 02: Decompose commandRouter.ts (1051 LOC) into per-command handlers and shared utilities so each file stays under 200 LOC

## Goal
Decompose commandRouter.ts (1051 LOC) into per-command handlers and shared utilities so each file stays under 200 LOC

## Tasks

### Task 1: Extract shared utilities from commandRouter into participant/utils/
**Files:** `extension/src/participant/utils/arguments.ts`, `extension/src/participant/utils/phase.ts`, `extension/src/participant/utils/memoryHelper.ts`, `extension/src/participant/utils/planUtils.ts`, `extension/src/participant/utils/commands.ts`, `extension/src/participant/commandRouter.ts`
**Action:**
Extract all private utility methods from CommandRouter into focused utility modules under participant/utils/. Each utility accepts deps as parameters instead of using this.deps. Update commandRouter.ts imports.

**Micro-steps:**
- Create participant/utils/ directory
- Extract arguments.ts: parseFeatureArgs, isValidFeatureSlug, parsePlanNumber
- Extract phase.ts: transitionPhase, getWorkspaceRoot (accept deps as parameter)
- Extract memoryHelper.ts: memory() wrapper, ensureEpic()
- Extract planUtils.ts: createDefaultPlanTasks, generatePlanArtifact, ensurePlanTaskMemoryLinks, detectLatestPlanNumber
- Extract commands.ts: runCommand()
- Update commandRouter.ts imports to use new utils
- Run type check and tests

**TDD:**
- required: `false`
- reason: Pure extraction refactor with no behavior change; existing tests cover behavior

**Verify:**
```bash
npm test --silent
cd extension && npx tsc --noEmit
```

**Done when:** [Observable outcome]

### Task 2: Extract command handlers into participant/handlers/
**Files:** `extension/src/participant/handlers/discussHandler.ts`, `extension/src/participant/handlers/planHandler.ts`, `extension/src/participant/handlers/implementHandler.ts`, `extension/src/participant/handlers/verifyHandler.ts`, `extension/src/participant/handlers/reviewHandler.ts`, `extension/src/participant/handlers/shipHandler.ts`, `extension/src/participant/handlers/quickHandler.ts`, `extension/src/participant/handlers/teamHandler.ts`, `extension/src/participant/handlers/lifecycleHandlers.ts`, `extension/src/participant/commandRouter.ts`
**Action:**
Extract each handleX method into its own handler file (or grouped file for small handlers). Each handler is an exported async function accepting (args, streamer, context, token, deps). CommandRouter becomes a thin dispatcher. Group spawn/status/resume/sync/debug/init/research/doctor into lifecycleHandlers.ts to avoid excessive file count.

**Micro-steps:**
- Create participant/handlers/ directory
- Define shared CommandHandlerContext type (deps + utility imports)
- Extract discussHandler.ts, planHandler.ts, implementHandler.ts, verifyHandler.ts, reviewHandler.ts, shipHandler.ts, quickHandler.ts, teamHandler.ts as exported async functions
- Group smaller handlers (spawn, status, resume, sync, debug, init, research, doctor) into lifecycleHandlers.ts
- Update commandRouter.ts registerHandlers() to import and wire handler functions
- Run type check and tests

**TDD:**
- required: `false`
- reason: Pure extraction refactor with no behavior change; existing tests cover behavior

**Verify:**
```bash
npm test --silent
cd extension && npx tsc --noEmit
```

**Done when:** [Observable outcome]

### Task 3: Verify commandRouter.ts is under 200 LOC and all tests pass
**Files:** `extension/src/participant/commandRouter.ts`
**Action:**
Verify decomposition achieved size targets. CommandRouter should be ~100-150 LOC (types, constructor, dispatch map, handle method). Each handler file ~30-80 LOC.

**Micro-steps:**
- Count lines in commandRouter.ts and each handler/utility file
- Verify commandRouter.ts <= 200 LOC
- Verify no handler file exceeds 200 LOC (except lifecycleHandlers.ts which groups 8 small handlers)
- Run full test suite
- Run TypeScript type check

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
refactor(participant): decompose commandRouter into per-command handlers and shared utils
```

# Plan 06: Fix security and async violations: cwd validation, output caps, shell injection guard, and replace all spawnSync with async spawn

## Goal
Fix security and async violations: cwd validation, output caps, shell injection guard, and replace all spawnSync with async spawn

## Tasks

### Task 1: Harden terminalTool security (W2, W3)
**Files:** `extension/src/tools/terminalTool.ts`, `tests/unit/terminalTool.test.ts`
**Action:**
For W2: After resolving workingDir, check `path.resolve(workingDir).startsWith(path.resolve(workspaceRoot))`. If false, return BLOCKED result. For W3: Add `const MAX_OUTPUT = 1_048_576` (1MB). In stdout/stderr handlers, check `stdout.length + chunk.length > MAX_OUTPUT` and call `proc.kill('SIGTERM')` + reject with 'Output exceeded limit' if so. Add inline test cases for both.

**Micro-steps:**
- W2: Add cwd validation that resolved path starts with workspace root. Return BLOCKED if outside workspace.
- W3: Add MAX_OUTPUT constant (1MB). In stdout/stderr data handlers, check accumulated length and kill process if exceeded.
- Add test cases for cwd validation (blocked outside workspace, allowed inside workspace)
- Add test cases for output cap (verify process killed on overflow)
- Run tests

**TDD:**
- required: `true`
- failingVerify:
  - `npm test --silent -- --testPathPattern terminalTool`
- passingVerify:
  - `npm test --silent -- --testPathPattern terminalTool`

**Verify:**
```bash
npm test --silent
cd extension && npx tsc --noEmit
```

**Done when:** [Observable outcome]

### Task 2: Guard verify commands against shell injection (W13) and replace spawnSync (W5, W6)
**Files:** `extension/src/participant/utils/commands.ts`, `extension/src/participant/handlers/doctorHandler.ts`, `extension/src/participant/handlers/verifyHandler.ts`
**Action:**
For W13: Extract isDangerous patterns to a shared utility (e.g., extension/src/tools/dangerousCommandCheck.ts) so both terminalTool.ts and commands.ts can import it. Add isDangerous check at top of runCommand(). For W5: Convert runCommand to use spawn with Promise wrapper (like terminalTool.executeCommand). For W6: Convert doctorHandler git status call to use async spawn. Ensure all callers already await these functions.

**Micro-steps:**
- W13: Import isDangerous patterns into commands.ts (or extract to shared util). Check command against isDangerous before execution. If blocked, return fail result with reason.
- W5: Replace spawnSync in commands.ts with async child_process.spawn wrapped in a Promise (same pattern as terminalTool.ts executeCommand)
- W6: Replace spawnSync in doctorHandler.ts with async child_process.execFile or spawn
- Update doctorHandler callers if function signature changes to async
- Run tests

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

### Task 3: Verify no spawnSync remains in participant/ or tools/ and shell injection path is closed
**Files:** `extension/src/participant/utils/commands.ts`
**Action:**
Confirm no spawnSync calls remain in participant/ or tools/ directories (memory/ and config/ are excluded as they use sync git ops by design). Verify isDangerous guard is in the verify command path.

**Micro-steps:**
- Run grep for spawnSync in extension/src/participant/ and extension/src/tools/ to confirm zero matches
- Verify isDangerous is applied in both terminalTool and commands.ts
- Run full test suite

**TDD:**
- required: `false`
- reason: Verification-only task, no code changes

**Verify:**
```bash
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
fix(security): harden cwd validation, cap output, guard verify commands, async-ify spawnSync
```

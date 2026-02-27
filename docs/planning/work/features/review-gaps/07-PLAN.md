# Plan 07: Fix orchestration correctness (leaked runs, synthetic review), align test suite with source code, and add missing test cases

## Goal
Fix orchestration correctness (leaked runs, synthetic review), align test suite with source code, and add missing test cases

## Tasks

### Task 1: Fix leaked orchestrator runs and synthetic review (W11, W12)
**Files:** `extension/src/participant/handlers/discussHandler.ts`, `extension/src/participant/handlers/planHandler.ts`, `extension/src/participant/handlers/reviewHandler.ts`
**Action:**
For W11: In discussHandler.ts finally block, add `await deps.orchestratorService.completeRun({ runId: orchestratorRunId, status: failed ? 'failed' : 'completed', summary: failed ? failureMessage : 'Discussion completed' })` guarded by `if (orchestratorRunId)`. Same pattern in planHandler.ts. For W12: Add a clear JSDoc comment above the review artifact construction explaining this is an automated pass/fail based on verify results, not a human code review.

**Micro-steps:**
- W11: Add completeRun() call in discussHandler.ts finally block (follow same pattern as implementHandler.ts)
- W11: Add completeRun() call in planHandler.ts finally block
- W12: Add JSDoc comment to reviewHandler.ts documenting that the review is a placeholder/automated check, not a full code review
- Run type check to verify completeRun calls compile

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

### Task 2: Align test inline logic with source and add missing test cases (W15)
**Files:** `tests/unit/workflowConfigLoader.test.ts`, `tests/unit/terminalTool.test.ts`, `tests/unit/environmentDetector.test.ts`
**Action:**
Sync inline test logic with current source. For workflowConfigLoader: add bootstrapContext config section to defaults. For terminalTool: add `exec 3>/dev/null` and `dd if=/dev/zero of=/dev/sda` as dangerous command test cases. For environmentDetector: add test cases that verify Django/Flask/pytest detection by checking the inline maps include Python entries.

**Micro-steps:**
- workflowConfigLoader.test.ts: Add missing bootstrapContext to inline defaults to match source getDefaults()
- terminalTool.test.ts: Add test cases for exec (file descriptor) and dd (destructive disk) patterns
- environmentDetector.test.ts: Add test cases for Python framework detection (Django manage.py, Flask app.py) and pytest detection
- Run tests to verify all new cases pass

**TDD:**
- required: `true`
- failingVerify:
  - `npm test --silent -- --testPathPattern 'workflowConfigLoader|terminalTool|environmentDetector'`
- passingVerify:
  - `npm test --silent -- --testPathPattern 'workflowConfigLoader|terminalTool|environmentDetector'`

**Verify:**
```bash
npm test --silent
```

**Done when:** [Observable outcome]

### Task 3: Final full-suite verification
**Files:** `extension/src/types/index.ts`
**Action:**
Run the complete verification suite: build, type check, all tests, grep for banned patterns. This is the final quality gate before re-review.

**Micro-steps:**
- Run full test suite (281+ tests)
- Run type check
- Run build
- Verify no as any or Record<string, any> in source
- Verify no spawnSync in participant/ or tools/

**TDD:**
- required: `false`
- reason: Verification-only task, no code changes

**Verify:**
```bash
npm run build
cd extension && npx tsc --noEmit
npm test --silent
```

**Done when:** [Observable outcome]

## Verification

After all tasks:
```bash
npm run build
cd extension && npx tsc --noEmit
npm test --silent
```

## Commit Message
```
fix(orchestration): complete leaked runs, align test suite with source, add missing test cases
```

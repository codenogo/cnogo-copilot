# Plan 03: Eliminate type safety gaps (14 any casts, untyped config loader) and harden shell command denylist

## Goal
Eliminate type safety gaps (14 any casts, untyped config loader) and harden shell command denylist

## Tasks

### Task 1: Type WorkflowConfigLoader with WorkflowConfig interface
**Files:** `extension/src/config/workflowConfigLoader.ts`, `extension/src/types/index.ts`
**Action:**
Define a complete WorkflowConfig interface in types/index.ts matching WORKFLOW.json structure. Replace all 7 Record<string, any> usages in workflowConfigLoader.ts. Use DeepPartial for merge() parameter types.

**Micro-steps:**
- Write failing test: instantiate WorkflowConfigLoader, call getConfig(), assert return type matches WorkflowConfig shape
- Run test to confirm RED (type mismatch or missing interface)
- Add WorkflowConfig interface to types/index.ts covering all WORKFLOW.json fields (enforcement, performance, agentTeams, etc.)
- Replace all Record<string, any> in workflowConfigLoader.ts with WorkflowConfig and typed sub-interfaces
- Update merge() to use Partial<WorkflowConfig> and recursive DeepPartial utility type
- Run tests to confirm GREEN

**TDD:**
- required: `true`
- failingVerify:
  - `cd extension && npx tsc --noEmit`
- passingVerify:
  - `cd extension && npx tsc --noEmit`
  - `npm test --silent`

**Verify:**
```bash
npm test --silent
cd extension && npx tsc --noEmit
```

**Done when:** [Observable outcome]

### Task 2: Eliminate remaining any casts and add artifact read validation
**Files:** `extension/src/participant/commandRouter.ts`, `extension/src/memory/core/dispatch.ts`, `extension/src/artifacts/artifactManager.ts`, `extension/src/tools/artifactTool.ts`
**Action:**
Replace all 14 any casts with proper types. Add AJV schema validation to artifactManager.read() to validate data matches schema before returning (currently only validates on write). Each cast site gets specific typing instead of blanket any.

**Micro-steps:**
- Write failing test: artifactManager.read() with invalid JSON returns error/null instead of silently casting
- Run test to confirm RED
- Audit all 14 any casts, replace each with proper type (union, unknown + narrowing, or typed interface)
- In commandRouter.ts: replace command as any with validated MemoryCommandName union
- In dispatch.ts: replace as any casts with proper normalization functions returning typed values
- In artifactManager.ts: add AJV schema validation on read() path (same validator used for write)
- In artifactTool.ts: replace data cast with proper typing
- Run type check and tests to confirm GREEN

**TDD:**
- required: `true`
- failingVerify:
  - `cd extension && npx tsc --noEmit`
- passingVerify:
  - `cd extension && npx tsc --noEmit`
  - `npm test --silent`

**Verify:**
```bash
npm test --silent
cd extension && npx tsc --noEmit
```

**Done when:** [Observable outcome]

### Task 3: Harden isDangerous() denylist and add allowlist prefixes
**Files:** `extension/src/tools/terminalTool.ts`, `tests/unit/hookManager.test.ts`
**Action:**
Expand isDangerous() patterns from 7 to ~15. Add patterns for: eval/exec, wget/curl pipe to interpreter, environment variable exfiltration, background process spawning, process substitution. Consider adding safe-prefix allowlist for npm/git/python3/npx/tsc commands.

**Micro-steps:**
- Write failing tests for new dangerous patterns (eval, base64 decode pipe, wget pipe, env var exfil, etc.)
- Write failing tests for allowlisted safe commands (npm, git, python3, npx, tsc, vitest)
- Run tests to confirm RED
- Add new denylist patterns to isDangerous(): eval, wget|curl pipe, env var exfil, background shells, process substitution
- Add allowlist prefix check: if command starts with known-safe prefix, bypass denylist (optional, for discussion)
- Run tests to confirm GREEN

**TDD:**
- required: `true`
- failingVerify:
  - `npm test --silent -- --reporter=verbose tests/unit/hookManager.test.ts`
- passingVerify:
  - `npm test --silent -- --reporter=verbose tests/unit/hookManager.test.ts`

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
fix(types): eliminate any casts, type config loader, harden shell denylist
```

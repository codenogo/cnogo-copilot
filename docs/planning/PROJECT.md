# Project: cnogo Copilot

> Multi-agent workflow orchestration for VS Code: a chat participant that guides teams through discuss → plan → implement → verify → review → ship using structured artifacts and a SQLite memory engine.

## Vision

cnogo Copilot turns VS Code's chat panel into a structured engineering process. Developers issue slash commands (`/discuss`, `/plan`, `/implement`, `/verify`, `/review`, `/ship`) and the extension orchestrates AI agents, tracks task state in a local SQLite memory engine, and produces JSON artifacts at each phase. Success means a team can go from idea to merged PR with full traceability, enforced TDD, and zero manual status tracking.

## Constraints

| Constraint | Reason |
|------------|--------|
| Max 800 LOC per source file | Keeps modules reviewable and testable; documented exceptions allowed |
| TypeScript strict mode | Compile-time safety across all extension modules |
| stdlib-only Python scripts | No pip dependencies for memory CLI scripts — runs anywhere |
| No secrets in repository | Keys, tokens, and credentials must never be committed |
| Tests live in root `tests/` | Extension source in `extension/src/`, tests in workspace `tests/` |

## Architecture

```
VS Code Chat Panel
       │  slash commands (/discuss, /plan, /implement …)
       ▼
┌──────────────────────────────────────────────────────┐
│  participant/                                        │
│  CommandRouter → command handlers (per-phase)        │
│  ResponseStreamer (streaming markdown output)         │
└─────────────────────┬────────────────────────────────┘
                      │
          ┌───────────▼──────────┐
          │  orchestrator/       │
          │  WorkflowStateMachine│
          │  HandoffManager      │
          │  SessionTracker      │
          └───────────┬──────────┘
                      │
     ┌────────────────┼────────────────┐
     ▼                ▼                ▼
┌─────────┐   ┌──────────────┐  ┌───────────────┐
│memory/  │   │artifacts/    │  │tools/         │
│MemoryEngine  ArtifactManager  TerminalTool    │
│SQLite DB│   │JSON artifacts│  │GitTool        │
│tasks,   │   │CONTEXT.json  │  │FileAnalysis   │
│epics    │   │PLAN.json     │  │TestRunner     │
└─────────┘   │SUMMARY.json  │  └───────────────┘
              │VERIFY.json   │
              │REVIEW.json   │
              └──────────────┘
                      │
              ┌───────▼──────┐
              │config/       │
              │WorkflowConfig│
              │Loader        │
              │EnvironmentDet│
              └──────────────┘
```

## Tech Stack

| Layer | Technology | Notes |
|-------|------------|-------|
| Extension runtime | TypeScript 5.x, VS Code Extension API | Strict mode, ESM modules with `.js` imports |
| Chat participant | VS Code Chat API (`vscode.chat`) | Slash commands, streaming responses |
| Task memory | SQLite via `better-sqlite3` | Embedded, workspace-local at `.cnogo/memory.db` |
| Memory CLI | Python 3 (stdlib only) | `scripts/workflow_memory.py` — no pip deps |
| Testing | Vitest | Unit/integration/e2e tiers; hand-rolled mocks, no vscode in unit tests |
| Build | esbuild (extension bundle) | CommonJS output for VS Code host |

## Patterns

### Code Organisation
- Layered by concern: `participant/` → `orchestrator/` → `memory/`, `artifacts/`, `tools/`, `config/`
- Each layer exports typed interfaces; cross-layer calls go through the public interface only
- Files: `kebab-case.ts` (utilities), `PascalCase.ts` (classes)
- Classes: `PascalCase`, functions: `camelCase`, constants: `SCREAMING_SNAKE_CASE`

### API Design
- Internal: TypeScript interfaces and dependency injection via `CommandHandlerDeps`
- Artifact schema: JSON with `schemaVersion: 2`, validated on read and write by `ArtifactValidator`
- Memory commands: string-keyed dispatch via `dispatchMemoryCommand(engine, cmd)`

### Testing
- Unit tests: inline logic extracted from VS Code-dependent modules; no `vscode` import in test files
- Integration tests: real filesystem with `fs.mkdtempSync` temp workspaces; cover memory lifecycle
- E2E tests: file-system and memory operations that work without VS Code runtime; chat-participant tests stay as `.todo()`
- Framework: Vitest with `environment: 'node'`; coverage target 80%+ on core modules

### Error Handling
- All async operations return typed result objects `{ ok: boolean; error?: string }` — no unhandled rejections
- Artifact read failures return `null`; callers check before use
- Memory engine errors surfaced via `MemoryResult.error` string; exit codes follow CLI conventions

## Non-Goals

- Real-time collaboration / multi-user sync (single-developer workspace tool)
- Cloud-hosted memory or remote database (all state is workspace-local)
- Support for VS Code web (requires Electron / Node.js APIs)
- Replacing git — the extension orchestrates git, not reimplements it

## Key Decisions

| Decision | Rationale | Date |
|----------|-----------|------|
| TypeScript-only memory engine (no Python at runtime) | Removes Python runtime requirement for extension users; Python scripts remain for CLI power users | 2026-02 |
| Artifact files committed to git | Full audit trail; teams can review planning decisions in PRs | 2026-02 |
| SQLite for task memory | Zero-infra, fast, reliable; `better-sqlite3` is synchronous and easy to mock | 2026-02 |
| Hand-rolled mocks over `vi.mock` for vscode | Avoids hoisting complexity; keeps tests readable and portable | 2026-02 |
| 800 LOC file invariant | Large files are a proxy for poor decomposition; enforced in `WorkflowConfigLoader` invariants | 2026-02 |
| E2E tests without VS Code host | `@vscode/test-electron` adds CI complexity; file-system and memory tests run in Node directly | 2026-02 |

---
*Last updated: 2026-02-26*

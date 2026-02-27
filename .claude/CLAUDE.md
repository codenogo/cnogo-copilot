# cnogo Workflow

Workflow engine documentation. Claude reads this automatically alongside your project's CLAUDE.md.

## Operating Principles

Apply these on every non-trivial task.

1. **Think Before Coding** — surface confusion and tradeoffs; ask when ambiguous
2. **Simplicity First** — minimum code that solves the problem; no speculative abstractions
3. **Surgical Changes** — touch only what's needed; don't refactor unrelated areas
4. **Goal-Driven Execution** — define success criteria; verify with commands/tests; loop until proven
5. **TDD Is Core** — treat test-first as default behavior for code changes; `/tdd` is the deep, explicit workflow
6. **Verification Before Completion** — no success claims without fresh command evidence
7. **Prefer Shared Utility Packages Over Hand-Rolled Helpers** — reuse shared helpers/packages before adding new utility implementations
8. **Don't Probe Data YOLO-Style** — avoid guess-and-check reads; use explicit schemas/contracts
9. **Validate Boundaries** — validate input/output at API, DB, filesystem, and network boundaries
10. **Typed SDKs** — prefer official typed SDKs/clients over ad-hoc HTTP calls when available

## Memory Engine

Structured task tracking (TypeScript + SQLite), initialized via `cnogo-memory init`:

```bash
# CLI access
cnogo-memory ready           # Show unblocked tasks
cnogo-memory prime           # Token-efficient context summary
cnogo-memory stats           # Aggregate statistics
cnogo-memory create "title"  # Create an issue
cnogo-memory show <id>       # Show issue details
cnogo-memory session-reconcile  # Fix orphaned issues after compaction
python3 scripts/workflow_checks.py discover --since-days 30  # Missed token-savings report
```

Persistence and recovery contract:
1. `sync` is the collaboration path and should remain issue-centric (stable, reviewable diffs).
2. `export/import` are the recovery path and should support full-state roundtrip (issues + orchestration/session/checkpoint/message ledger).
3. During reconcile fallback, closing issues must require per-task evidence (`status=merged`, persisted merged session item, or git ancestry), not run-level merge hints alone.

Key files:
- `extension/src/memory/core/` — TypeScript memory engine and repositories
- `extension/src/memory/cli.ts` — `cnogo-memory` CLI entrypoint
- `.cnogo/memory.db` — SQLite runtime (gitignored)
- `.cnogo/issues.jsonl` — Git-tracked sync format

## Planning Docs

- Current state: memory engine (`prime()` for context summary)
- Project vision: `docs/planning/PROJECT.md`
- Roadmap: `docs/planning/ROADMAP.md`
- Feature work: `docs/planning/work/features/`
- Quick tasks: `docs/planning/work/quick/`
- Research: `docs/planning/work/research/`

## Skills Library

Reusable domain expertise, lazy-loaded by commands:
- `.claude/skills/` — code review, security scanning, performance analysis, API review, test writing, debug investigation, refactor safety, release readiness
- workflow skills: contract integrity, worktree merge recovery, memory sync reconciliation, changed-scope verification, artifact token budgeting, boundary/SDK enforcement, feature lifecycle closure

## Security

- Never commit: secrets, keys, credentials, `.env` files
- PreToolUse hooks block dangerous commands, scan commit input for secrets, and log token-optimization hints
- Always validate user input at system boundaries

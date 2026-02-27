# Architectural Review: cnogo Copilot Extension

## System Architecture

Two-layer system:
- **cnogo Workflow** — dev tooling (Python scripts, `.claude/commands/`) used by Claude Code to work on this codebase
- **cnogo Copilot** — VS Code extension (fully TypeScript) that ships to users

This review covers the **extension runtime** only.

### Extension Runtime Layers

```
User (@meridian /command)
  → participant/CommandRouter → handlers (per-phase)
    → orchestrator/OrchestratorService (run/session tracking)
      → memory/MemoryEngine (SQLite via better-sqlite3)
      → tools/ (terminal, git, artifact execution)
      → artifacts/ (JSON contract read/write/validate)
    → agentRunner (LM API loop with tool invocation)
```

## Decisions

1. **Scope**: Extension runtime only. Python scripts are cnogo workflow tooling, not extension runtime.
2. **Worktree safety**: Session state needs locking or SQLite migration; merge state must be validated; cleanup must be idempotent.
3. **SQLite concurrency**: Task claim needs CAS; blocked_cache needs freshness tracking.
4. **Process management**: SIGKILL fallback after SIGTERM; agent sessions must always complete.

## Findings Summary

| ID | Severity | Area | Title |
|----|----------|------|-------|
| C1 | CRITICAL | Worktree | Session state file race condition (no locking) |
| C2 | CRITICAL | Worktree | Merge abort leaves repo in bad state |
| C3 | CRITICAL | Worktree | Cleanup not guaranteed on process crash |
| H1 | HIGH | SQLite | Task claim race — no CAS on assignee |
| H2 | HIGH | Process | No SIGKILL fallback after SIGTERM |
| H3 | HIGH | SQLite | Blocked cache staleness |
| H4 | HIGH | Orchestrator | Agent sessions stuck in 'working' |
| H5 | HIGH | Artifacts | Artifact read returns silent null |
| H6 | HIGH | Config | Config load silently falls back to defaults |
| M1 | MEDIUM | Memory | Sync file write can be interrupted |
| M2 | MEDIUM | Session | Git output not defensively parsed |
| M3 | MEDIUM | Session | Worktree path not validated for traversal |
| M4 | MEDIUM | Worktree | Tier 2 merge commit failure has no rollback |
| M5 | MEDIUM | Worktree | Cleanup marked 'cleaned' on partial failure |
| M6 | MEDIUM | Orchestrator | Non-terminal sessions never cleaned |
| M7 | MEDIUM | Memory | JSON.stringify silent data loss |

## Critical Findings Detail

### C1: Session State File Race Condition
`.cnogo/worktree-session.json` has no locking. All agents share it via symlink. Concurrent read-modify-write means `merged_so_far` can be corrupted.
**Fix**: Move session state to SQLite (`worktree_sessions` table already exists) or add file locking.

### C2: Merge Abort Leaves Repo in Bad State
If `git merge --abort` fails, main repo stays in merge state. No check for `MERGE_HEAD` before starting merge.
**Fix**: Check git status at merge start. Add `--abort` in Tier 2 failure path.

### C3: Cleanup Not Guaranteed on Crash
Process crash escapes `finally` block. Worktrees and branches remain orphaned.
**Fix**: Scan `git worktree list` on session-setup. Remove orphans before creating new worktrees.

## Constraints

- Extension runtime must remain fully TypeScript
- SQLite via better-sqlite3 — no external DB dependencies
- Worktree operations must be idempotent and crash-recoverable
- Backward compatibility with existing memory.db schema
- VS Code extension host is single-threaded (but spawns child processes)

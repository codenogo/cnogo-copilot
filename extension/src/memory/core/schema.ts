import type Database from 'better-sqlite3';

const CORE_TABLES_SQL = `
CREATE TABLE IF NOT EXISTS issues (
  id TEXT PRIMARY KEY,
  content_hash TEXT DEFAULT '',
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  status TEXT DEFAULT 'open'
    CHECK(status IN ('open', 'in_progress', 'closed')),
  state TEXT DEFAULT 'open'
    CHECK(state IN ('open', 'in_progress', 'done_by_worker', 'verified', 'closed', 'ready_to_close')),
  issue_type TEXT DEFAULT 'task'
    CHECK(issue_type IN ('epic', 'plan', 'task', 'subtask', 'bug', 'quick', 'background')),
  priority INTEGER DEFAULT 2
    CHECK(priority >= 0 AND priority <= 4),
  assignee TEXT DEFAULT '',
  owner_actor TEXT DEFAULT '',
  feature_slug TEXT DEFAULT '',
  plan_number TEXT DEFAULT '',
  phase TEXT DEFAULT 'discuss'
    CHECK(phase IN ('discuss', 'plan', 'implement', 'review', 'ship')),
  close_reason TEXT DEFAULT '',
  metadata TEXT DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  closed_at TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS dependencies (
  issue_id TEXT NOT NULL,
  depends_on_id TEXT NOT NULL,
  dep_type TEXT DEFAULT 'blocks'
    CHECK(dep_type IN ('blocks', 'parent-child', 'related', 'discovered-from')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (issue_id, depends_on_id),
  FOREIGN KEY (issue_id) REFERENCES issues(id),
  FOREIGN KEY (depends_on_id) REFERENCES issues(id)
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  issue_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  actor TEXT DEFAULT '',
  data TEXT DEFAULT '{}',
  created_at TEXT NOT NULL,
  FOREIGN KEY (issue_id) REFERENCES issues(id)
);

CREATE TABLE IF NOT EXISTS labels (
  issue_id TEXT NOT NULL,
  label TEXT NOT NULL,
  PRIMARY KEY (issue_id, label),
  FOREIGN KEY (issue_id) REFERENCES issues(id)
);

CREATE TABLE IF NOT EXISTS blocked_cache (
  issue_id TEXT PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS child_counters (
  parent_id TEXT PRIMARY KEY,
  next_child INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS schema_info (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE INDEX IF NOT EXISTS idx_issues_status ON issues(status);
CREATE INDEX IF NOT EXISTS idx_issues_type ON issues(issue_type);
CREATE INDEX IF NOT EXISTS idx_issues_feature ON issues(feature_slug);
CREATE INDEX IF NOT EXISTS idx_issues_assignee ON issues(assignee);
CREATE INDEX IF NOT EXISTS idx_issues_priority ON issues(priority);
CREATE INDEX IF NOT EXISTS idx_deps_depends_on ON dependencies(depends_on_id);
CREATE INDEX IF NOT EXISTS idx_deps_type ON dependencies(dep_type);
CREATE INDEX IF NOT EXISTS idx_events_issue ON events(issue_id);
CREATE INDEX IF NOT EXISTS idx_labels_label ON labels(label);
CREATE INDEX IF NOT EXISTS idx_issues_state ON issues(state);
CREATE INDEX IF NOT EXISTS idx_issues_owner ON issues(owner_actor);
CREATE INDEX IF NOT EXISTS idx_issues_phase ON issues(phase);
`;

const ADDITIVE_TABLES_SQL = `
CREATE TABLE IF NOT EXISTS feature_phases (
  feature_slug TEXT PRIMARY KEY,
  phase TEXT NOT NULL
    CHECK(phase IN ('discuss', 'plan', 'implement', 'verify', 'review', 'ship')),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS worktree_sessions (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL UNIQUE,
  feature_slug TEXT NOT NULL,
  base_branch TEXT NOT NULL,
  base_commit TEXT NOT NULL DEFAULT '',
  target_branch TEXT NOT NULL,
  merge_order TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active', 'conflict', 'merged', 'cleaned')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  merged_index INTEGER NOT NULL DEFAULT -1,
  conflict_index INTEGER NOT NULL DEFAULT -1,
  conflict_files TEXT NOT NULL DEFAULT '[]',
  resolved_tier INTEGER NOT NULL DEFAULT 0,
  cleaned_at TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS worktree_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  issue_id TEXT NOT NULL,
  branch TEXT NOT NULL,
  worktree_path TEXT NOT NULL,
  merge_order INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending', 'merged', 'conflict', 'skipped')),
  merged_at TEXT NOT NULL DEFAULT '',
  conflict_files TEXT NOT NULL DEFAULT '[]',
  resolved_tier INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(session_id, issue_id),
  FOREIGN KEY (session_id) REFERENCES worktree_sessions(id)
);

CREATE TABLE IF NOT EXISTS worktree_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  FOREIGN KEY (session_id) REFERENCES worktree_sessions(id)
);

CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  feature_slug TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL DEFAULT 'team'
    CHECK(mode IN ('solo', 'team')),
  command TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active', 'completed', 'failed', 'cancelled')),
  started_at TEXT NOT NULL,
  completed_at TEXT NOT NULL DEFAULT '',
  metadata TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS agent_sessions (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  agent_name TEXT NOT NULL,
  capability TEXT NOT NULL DEFAULT '',
  task_id TEXT NOT NULL DEFAULT '',
  parent_agent TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'queued'
    CHECK(state IN ('queued', 'working', 'stalled', 'done', 'failed', 'cancelled')),
  turns INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL,
  last_activity_at TEXT NOT NULL,
  completed_at TEXT NOT NULL DEFAULT '',
  metadata TEXT NOT NULL DEFAULT '{}',
  FOREIGN KEY (run_id) REFERENCES runs(id)
);

CREATE TABLE IF NOT EXISTS orchestrator_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL,
  session_id TEXT NOT NULL DEFAULT '',
  agent_name TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL,
  level TEXT NOT NULL DEFAULT 'info'
    CHECK(level IN ('debug', 'info', 'warn', 'error')),
  data TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  FOREIGN KEY (run_id) REFERENCES runs(id)
);

CREATE TABLE IF NOT EXISTS agent_messages (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  from_agent TEXT NOT NULL,
  to_agent TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK(status IN ('queued', 'delivered', 'read')),
  created_at TEXT NOT NULL,
  read_at TEXT NOT NULL DEFAULT '',
  metadata TEXT NOT NULL DEFAULT '{}',
  FOREIGN KEY (run_id) REFERENCES runs(id)
);

CREATE TABLE IF NOT EXISTS run_checkpoints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL DEFAULT '',
  feature_slug TEXT NOT NULL DEFAULT '',
  command TEXT NOT NULL DEFAULT '',
  step TEXT NOT NULL,
  checkpoint_type TEXT NOT NULL DEFAULT 'transition'
    CHECK(checkpoint_type IN ('transition', 'resume', 'manual')),
  payload TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_feature_phases_phase ON feature_phases(phase);
CREATE INDEX IF NOT EXISTS idx_worktree_items_session ON worktree_items(session_id);
CREATE INDEX IF NOT EXISTS idx_worktree_items_status ON worktree_items(status);
CREATE INDEX IF NOT EXISTS idx_worktree_events_session ON worktree_events(session_id);
CREATE INDEX IF NOT EXISTS idx_runs_status ON runs(status);
CREATE INDEX IF NOT EXISTS idx_runs_feature ON runs(feature_slug);
CREATE INDEX IF NOT EXISTS idx_agent_sessions_run ON agent_sessions(run_id);
CREATE INDEX IF NOT EXISTS idx_agent_sessions_state ON agent_sessions(state);
CREATE INDEX IF NOT EXISTS idx_orchestrator_events_run ON orchestrator_events(run_id);
CREATE INDEX IF NOT EXISTS idx_orchestrator_events_level ON orchestrator_events(level);
CREATE INDEX IF NOT EXISTS idx_agent_messages_run ON agent_messages(run_id);
CREATE INDEX IF NOT EXISTS idx_agent_messages_to ON agent_messages(to_agent, status);
CREATE INDEX IF NOT EXISTS idx_run_checkpoints_run ON run_checkpoints(run_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_run_checkpoints_feature ON run_checkpoints(feature_slug, id DESC);
`;

function columnExists(db: Database.Database, table: string, column: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name?: string }>;
  return rows.some((row) => row.name === column);
}

function ensureColumn(db: Database.Database, table: string, column: string, definition: string): void {
  if (columnExists(db, table, column)) return;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

export function applySchema(db: Database.Database): void {
  db.exec(CORE_TABLES_SQL);
  db.exec(ADDITIVE_TABLES_SQL);
  ensureColumn(db, 'worktree_sessions', 'base_commit', "TEXT NOT NULL DEFAULT ''");
  db.prepare(`INSERT OR REPLACE INTO schema_info(key, value) VALUES('version', '6')`).run();
}

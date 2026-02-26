"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.applySchema = applySchema;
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

CREATE INDEX IF NOT EXISTS idx_feature_phases_phase ON feature_phases(phase);
CREATE INDEX IF NOT EXISTS idx_worktree_items_session ON worktree_items(session_id);
CREATE INDEX IF NOT EXISTS idx_worktree_items_status ON worktree_items(status);
CREATE INDEX IF NOT EXISTS idx_worktree_events_session ON worktree_events(session_id);
`;
function applySchema(db) {
    db.exec(CORE_TABLES_SQL);
    db.exec(ADDITIVE_TABLES_SQL);
    db.prepare(`INSERT OR REPLACE INTO schema_info(key, value) VALUES('version', '3')`).run();
}
//# sourceMappingURL=schema.js.map
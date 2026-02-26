"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DependencyRepository = void 0;
const shared_js_1 = require("./shared.js");
class DependencyRepository {
    db;
    constructor(db) {
        this.db = db;
    }
    list() {
        return this.db.prepare('SELECT * FROM dependencies ORDER BY created_at ASC').all();
    }
    listForIssue(issueId) {
        return this.db.prepare('SELECT * FROM dependencies WHERE issue_id = ? ORDER BY created_at ASC').all(issueId);
    }
    listBlockedBy(issueId) {
        return this.db.prepare('SELECT * FROM dependencies WHERE depends_on_id = ? ORDER BY created_at ASC').all(issueId);
    }
    add(issueId, dependsOnId, depType = 'blocks') {
        this.db
            .prepare(`
        INSERT OR IGNORE INTO dependencies(issue_id, depends_on_id, dep_type, created_at)
        VALUES(?, ?, ?, ?)
      `)
            .run(issueId, dependsOnId, depType, (0, shared_js_1.nowIso)());
    }
    remove(issueId, dependsOnId) {
        this.db.prepare('DELETE FROM dependencies WHERE issue_id = ? AND depends_on_id = ?').run(issueId, dependsOnId);
    }
    removeByIssue(issueId) {
        this.db.prepare('DELETE FROM dependencies WHERE issue_id = ? OR depends_on_id = ?').run(issueId, issueId);
    }
}
exports.DependencyRepository = DependencyRepository;
//# sourceMappingURL=dependencyRepository.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LabelRepository = void 0;
class LabelRepository {
    db;
    constructor(db) {
        this.db = db;
    }
    add(issueId, label) {
        if (!label.trim())
            return;
        this.db.prepare('INSERT OR IGNORE INTO labels(issue_id, label) VALUES(?, ?)').run(issueId, label.trim());
    }
    replace(issueId, labels) {
        this.db.prepare('DELETE FROM labels WHERE issue_id = ?').run(issueId);
        for (const label of labels) {
            this.add(issueId, label);
        }
    }
    list(issueId) {
        const rows = this.db.prepare('SELECT label FROM labels WHERE issue_id = ? ORDER BY label ASC').all(issueId);
        return rows.map((row) => row.label);
    }
    listAll() {
        return this.db.prepare('SELECT issue_id, label FROM labels ORDER BY issue_id ASC, label ASC').all();
    }
}
exports.LabelRepository = LabelRepository;
//# sourceMappingURL=labelRepository.js.map
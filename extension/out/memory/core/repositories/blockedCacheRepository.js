"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BlockedCacheRepository = void 0;
class BlockedCacheRepository {
    db;
    constructor(db) {
        this.db = db;
    }
    replace(issueIds) {
        const insert = this.db.prepare('INSERT OR IGNORE INTO blocked_cache(issue_id) VALUES(?)');
        const tx = this.db.transaction((ids) => {
            this.db.prepare('DELETE FROM blocked_cache').run();
            for (const id of ids) {
                insert.run(id);
            }
        });
        tx(issueIds);
    }
    list() {
        const rows = this.db.prepare('SELECT issue_id FROM blocked_cache ORDER BY issue_id ASC').all();
        return rows.map((row) => row.issue_id);
    }
}
exports.BlockedCacheRepository = BlockedCacheRepository;
//# sourceMappingURL=blockedCacheRepository.js.map
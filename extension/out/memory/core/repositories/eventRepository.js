"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EventRepository = void 0;
const shared_js_1 = require("./shared.js");
class EventRepository {
    db;
    constructor(db) {
        this.db = db;
    }
    log(issueId, eventType, actor, data = {}) {
        this.db
            .prepare(`
        INSERT INTO events(issue_id, event_type, actor, data, created_at)
        VALUES(?, ?, ?, ?, ?)
      `)
            .run(issueId, eventType, actor, (0, shared_js_1.stringifyJson)(data), (0, shared_js_1.nowIso)());
    }
    list(issueId, limit = 100) {
        return this.db
            .prepare('SELECT * FROM events WHERE issue_id = ? ORDER BY id DESC LIMIT ?')
            .all(issueId, Math.max(1, Math.min(limit, 500)));
    }
    listAll() {
        return this.db.prepare('SELECT * FROM events ORDER BY id ASC').all();
    }
}
exports.EventRepository = EventRepository;
//# sourceMappingURL=eventRepository.js.map
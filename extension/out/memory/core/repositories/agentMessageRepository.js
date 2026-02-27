"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgentMessageRepository = void 0;
const shared_js_1 = require("./shared.js");
function randomSuffix() {
    return Math.floor(Math.random() * 1_679_616).toString(36).padStart(4, '0');
}
function normalizeStatus(value) {
    if (value === 'delivered' || value === 'read') {
        return value;
    }
    return 'queued';
}
class AgentMessageRepository {
    db;
    constructor(db) {
        this.db = db;
    }
    send(input) {
        const runId = input.runId.trim();
        const fromAgent = input.fromAgent.trim();
        const toAgent = input.toAgent.trim();
        if (!runId || !fromAgent || !toAgent) {
            throw new Error('runId, fromAgent, and toAgent are required');
        }
        const id = `msg-${Date.now().toString(36)}${randomSuffix()}`;
        const status = normalizeStatus(input.status);
        const createdAt = (0, shared_js_1.nowIso)();
        const readAt = status === 'read' ? createdAt : '';
        this.db
            .prepare(`
        INSERT INTO agent_messages(
          id, run_id, from_agent, to_agent, subject, body, status, created_at, read_at, metadata
        ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
            .run(id, runId, fromAgent, toAgent, input.subject?.trim() ?? '', input.body ?? '', status, createdAt, readAt, (0, shared_js_1.stringifyJson)(input.metadata ?? {}));
        return this.get({ id });
    }
    get(input) {
        return this.db
            .prepare('SELECT * FROM agent_messages WHERE id = ?')
            .get(input.id);
    }
    list(input) {
        const runId = input.runId.trim();
        if (!runId) {
            throw new Error('runId is required');
        }
        const conditions = ['run_id = ?'];
        const params = [runId];
        if (input.fromAgent?.trim()) {
            conditions.push('from_agent = ?');
            params.push(input.fromAgent.trim());
        }
        if (input.toAgent?.trim()) {
            conditions.push('to_agent = ?');
            params.push(input.toAgent.trim());
        }
        if (input.status) {
            conditions.push('status = ?');
            params.push(normalizeStatus(input.status));
        }
        const limit = Math.max(1, Math.min(input.limit ?? 100, 1000));
        return this.db
            .prepare(`
        SELECT *
          FROM agent_messages
         WHERE ${conditions.join(' AND ')}
         ORDER BY created_at DESC, id DESC
         LIMIT ?
      `)
            .all(...params, limit);
    }
    markRead(input) {
        const current = this.get(input);
        if (!current) {
            throw new Error(`Agent message not found: ${input.id}`);
        }
        if (current.status === 'read') {
            return current;
        }
        this.db
            .prepare(`
        UPDATE agent_messages
           SET status = 'read',
               read_at = ?
         WHERE id = ?
      `)
            .run((0, shared_js_1.nowIso)(), input.id);
        return this.get(input);
    }
}
exports.AgentMessageRepository = AgentMessageRepository;
//# sourceMappingURL=agentMessageRepository.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CheckpointRepository = void 0;
const shared_js_1 = require("./shared.js");
function normalizeType(value) {
    if (value === 'resume' || value === 'manual') {
        return value;
    }
    return 'transition';
}
class CheckpointRepository {
    db;
    constructor(db) {
        this.db = db;
    }
    create(input) {
        if (!input.step?.trim()) {
            throw new Error('checkpoint step is required');
        }
        const runId = input.runId?.trim() ?? '';
        const feature = input.feature?.trim() ?? '';
        const command = input.command?.trim() ?? '';
        const step = input.step.trim();
        const checkpointType = normalizeType(input.type);
        const payload = (0, shared_js_1.stringifyJson)(input.payload ?? {});
        const createdAt = (0, shared_js_1.nowIso)();
        const result = this.db
            .prepare(`
        INSERT INTO run_checkpoints(
          run_id, feature_slug, command, step, checkpoint_type, payload, created_at
        ) VALUES(?, ?, ?, ?, ?, ?, ?)
      `)
            .run(runId, feature, command, step, checkpointType, payload, createdAt);
        return this.db
            .prepare('SELECT * FROM run_checkpoints WHERE id = ?')
            .get(result.lastInsertRowid);
    }
    latest(input = {}) {
        if (input.runId?.trim()) {
            return this.db
                .prepare('SELECT * FROM run_checkpoints WHERE run_id = ? ORDER BY id DESC LIMIT 1')
                .get(input.runId.trim());
        }
        if (input.feature?.trim()) {
            return this.db
                .prepare('SELECT * FROM run_checkpoints WHERE feature_slug = ? ORDER BY id DESC LIMIT 1')
                .get(input.feature.trim());
        }
        return this.db
            .prepare('SELECT * FROM run_checkpoints ORDER BY id DESC LIMIT 1')
            .get();
    }
    listRecent(limit = 20, input = {}) {
        const boundedLimit = Math.max(1, Math.min(limit, 500));
        if (input.runId?.trim()) {
            return this.db
                .prepare('SELECT * FROM run_checkpoints WHERE run_id = ? ORDER BY id DESC LIMIT ?')
                .all(input.runId.trim(), boundedLimit);
        }
        if (input.feature?.trim()) {
            return this.db
                .prepare('SELECT * FROM run_checkpoints WHERE feature_slug = ? ORDER BY id DESC LIMIT ?')
                .all(input.feature.trim(), boundedLimit);
        }
        return this.db
            .prepare('SELECT * FROM run_checkpoints ORDER BY id DESC LIMIT ?')
            .all(boundedLimit);
    }
}
exports.CheckpointRepository = CheckpointRepository;
//# sourceMappingURL=checkpointRepository.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FeaturePhaseRepository = void 0;
const shared_js_1 = require("./shared.js");
class FeaturePhaseRepository {
    db;
    constructor(db) {
        this.db = db;
    }
    get(feature) {
        return this.db.prepare('SELECT * FROM feature_phases WHERE feature_slug = ?').get(feature);
    }
    set(feature, phase) {
        const ts = (0, shared_js_1.nowIso)();
        this.db
            .prepare(`
        INSERT INTO feature_phases(feature_slug, phase, updated_at)
        VALUES(?, ?, ?)
        ON CONFLICT(feature_slug) DO UPDATE SET phase = excluded.phase, updated_at = excluded.updated_at
      `)
            .run(feature, phase, ts);
        return this.get(feature);
    }
}
exports.FeaturePhaseRepository = FeaturePhaseRepository;
//# sourceMappingURL=featurePhaseRepository.js.map
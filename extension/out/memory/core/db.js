"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MemoryDb = void 0;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const better_sqlite3_1 = __importDefault(require("better-sqlite3"));
const schema_js_1 = require("./schema.js");
class MemoryDb {
    db;
    dbPath;
    constructor(options) {
        const cnogoDir = node_path_1.default.join(options.workspaceRoot, '.cnogo');
        node_fs_1.default.mkdirSync(cnogoDir, { recursive: true });
        this.dbPath = options.dbPath ?? node_path_1.default.join(cnogoDir, 'memory.db');
        this.db = new better_sqlite3_1.default(this.dbPath);
        this.bootstrap();
    }
    bootstrap() {
        this.db.pragma('journal_mode = WAL');
        this.db.pragma('foreign_keys = ON');
        this.db.pragma('busy_timeout = 5000');
        this.db.pragma('synchronous = NORMAL');
        (0, schema_js_1.applySchema)(this.db);
    }
    get connection() {
        return this.db;
    }
    get path() {
        return this.dbPath;
    }
    close() {
        this.db.close();
    }
    health() {
        const journalMode = this.db.pragma('journal_mode', { simple: true });
        const foreignKeys = this.db.pragma('foreign_keys', { simple: true });
        const integrityRow = this.db.prepare('PRAGMA integrity_check').get();
        const schemaRow = this.db.prepare(`SELECT value FROM schema_info WHERE key = 'version'`).get();
        return {
            dbPath: this.dbPath,
            journalMode,
            foreignKeys,
            integrity: integrityRow?.integrity_check ?? 'unknown',
            schemaVersion: schemaRow?.value ?? 'unknown',
        };
    }
}
exports.MemoryDb = MemoryDb;
//# sourceMappingURL=db.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TypeScriptMemoryService = void 0;
const engine_js_1 = require("./core/engine.js");
const dispatch_js_1 = require("./core/dispatch.js");
class TypeScriptMemoryService {
    workspaceRoot;
    engine;
    constructor(workspaceRoot) {
        this.workspaceRoot = workspaceRoot;
        this.engine = workspaceRoot ? new engine_js_1.MemoryEngine(workspaceRoot) : null;
    }
    async execute(command) {
        if (!this.workspaceRoot || !this.engine) {
            return {
                ok: false,
                stdout: '',
                stderr: '',
                error: 'No workspace folder open',
                exitCode: 1,
            };
        }
        return (0, dispatch_js_1.dispatchMemoryCommand)(this.engine, command);
    }
    health() {
        if (!this.engine) {
            return {
                ok: false,
                error: 'No workspace folder open',
            };
        }
        return {
            ok: true,
            backend: 'typescript-sqlite',
            ...this.engine.health(),
        };
    }
    dispose() {
        this.engine?.dispose();
    }
}
exports.TypeScriptMemoryService = TypeScriptMemoryService;
//# sourceMappingURL=memoryService.js.map
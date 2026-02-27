"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerAllTools = registerAllTools;
const vscode = __importStar(require("vscode"));
const diagnosticsTool_js_1 = require("./diagnosticsTool.js");
const fileAnalysisTool_js_1 = require("./fileAnalysisTool.js");
const testRunnerTool_js_1 = require("./testRunnerTool.js");
const terminalTool_js_1 = require("./terminalTool.js");
const gitTool_js_1 = require("./gitTool.js");
const reviewAnnotationTool_js_1 = require("./reviewAnnotationTool.js");
const artifactTool_js_1 = require("./artifactTool.js");
const memoryQueryTool_js_1 = require("./memoryQueryTool.js");
const memoryCommandTool_js_1 = require("./memoryCommandTool.js");
const MEMORY_TOOL_MAPPINGS = [
    { toolId: 'memory_create', command: 'create' },
    { toolId: 'memory_show', command: 'show' },
    { toolId: 'memory_list', command: 'list' },
    { toolId: 'memory_claim', command: 'claim' },
    { toolId: 'memory_report_done', command: 'report-done' },
    { toolId: 'memory_close', command: 'close' },
    { toolId: 'memory_release', command: 'release' },
    { toolId: 'memory_update', command: 'update' },
    { toolId: 'memory_history', command: 'history' },
    { toolId: 'memory_takeover', command: 'takeover' },
    { toolId: 'memory_ready', command: 'ready' },
    { toolId: 'memory_prime', command: 'prime' },
    { toolId: 'memory_stats', command: 'stats' },
    { toolId: 'memory_stalled', command: 'stalled' },
    { toolId: 'memory_checkpoint', command: 'checkpoint' },
    { toolId: 'memory_add_dep', command: 'add-dep' },
    { toolId: 'memory_remove_dep', command: 'remove-dep' },
    { toolId: 'memory_graph', command: 'graph' },
    { toolId: 'memory_cycles', command: 'cycles' },
    { toolId: 'memory_phase_get', command: 'phase-get' },
    { toolId: 'memory_phase_set', command: 'phase-set' },
    { toolId: 'memory_sync', command: 'sync' },
    { toolId: 'memory_import', command: 'import' },
    { toolId: 'memory_export', command: 'export' },
    { toolId: 'memory_session_setup', command: 'session-setup' },
    { toolId: 'memory_session_status', command: 'session-status' },
    { toolId: 'memory_session_merge', command: 'session-merge' },
    { toolId: 'memory_session_cleanup', command: 'session-cleanup' },
    { toolId: 'memory_session_reconcile', command: 'session-reconcile' },
];
function registerAllTools(_context, deps) {
    const disposables = [];
    disposables.push(vscode.lm.registerTool('cnogo_getDiagnostics', new diagnosticsTool_js_1.DiagnosticsTool()));
    disposables.push(vscode.lm.registerTool('cnogo_analyzeFile', new fileAnalysisTool_js_1.FileAnalysisTool()));
    disposables.push(vscode.lm.registerTool('cnogo_runTests', new testRunnerTool_js_1.TestRunnerTool()));
    disposables.push(vscode.lm.registerTool('cnogo_terminal', new terminalTool_js_1.TerminalTool()));
    disposables.push(vscode.lm.registerTool('cnogo_git', new gitTool_js_1.GitTool()));
    disposables.push(vscode.lm.registerTool('cnogo_annotate', new reviewAnnotationTool_js_1.ReviewAnnotationTool()));
    disposables.push(vscode.lm.registerTool('cnogo_artifact', new artifactTool_js_1.ArtifactTool()));
    for (const mapping of MEMORY_TOOL_MAPPINGS) {
        disposables.push(vscode.lm.registerTool(mapping.toolId, new memoryCommandTool_js_1.MemoryCommandTool(mapping.toolId, mapping.command, deps.memoryService)));
    }
    // Backward-compatible alias used by existing prompt contracts.
    disposables.push(vscode.lm.registerTool('cnogo_memoryQuery', new memoryQueryTool_js_1.MemoryQueryTool(deps.memoryService)));
    return disposables;
}
//# sourceMappingURL=registerTools.js.map
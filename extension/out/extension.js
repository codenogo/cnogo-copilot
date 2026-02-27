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
exports.activate = activate;
exports.deactivate = deactivate;
const vscode = __importStar(require("vscode"));
const cnogoParticipant_js_1 = require("./participant/cnogoParticipant.js");
const registerTools_js_1 = require("./tools/registerTools.js");
const workflowStateMachine_js_1 = require("./orchestrator/workflowStateMachine.js");
const handoffManager_js_1 = require("./orchestrator/handoffManager.js");
const sessionTracker_js_1 = require("./orchestrator/sessionTracker.js");
const artifactManager_js_1 = require("./artifacts/artifactManager.js");
const hookManager_js_1 = require("./hooks/hookManager.js");
const tokenBudgetManager_js_1 = require("./budget/tokenBudgetManager.js");
const progressDashboard_js_1 = require("./dashboard/progressDashboard.js");
const workflowConfigLoader_js_1 = require("./config/workflowConfigLoader.js");
const memoryService_js_1 = require("./memory/memoryService.js");
const orchestratorService_js_1 = require("./orchestrator/orchestratorService.js");
const agentRunner_js_1 = require("./orchestrator/agentRunner.js");
async function activate(context) {
    console.log('cnogo-copilot activating...');
    const configLoader = new workflowConfigLoader_js_1.WorkflowConfigLoader();
    try {
        await configLoader.load();
    }
    catch (error) {
        console.error(`cnogo: failed to load WORKFLOW.json, using defaults (${error.message})`);
    }
    const artifactManager = new artifactManager_js_1.ArtifactManager();
    const stateMachine = new workflowStateMachine_js_1.WorkflowStateMachine(artifactManager);
    const hookManager = new hookManager_js_1.HookManager(configLoader);
    const budgetManager = new tokenBudgetManager_js_1.TokenBudgetManager(configLoader);
    const handoffManager = new handoffManager_js_1.HandoffManager();
    const sessionTracker = new sessionTracker_js_1.SessionTracker();
    const dashboard = new progressDashboard_js_1.ProgressDashboard(context, stateMachine);
    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const memoryService = new memoryService_js_1.TypeScriptMemoryService(workspaceRoot);
    const orchestratorService = new orchestratorService_js_1.OrchestratorService(memoryService);
    const agentRunner = new agentRunner_js_1.AgentRunner(workspaceRoot, handoffManager);
    context.subscriptions.push({ dispose: () => memoryService.dispose() });
    const toolDisposables = (0, registerTools_js_1.registerAllTools)(context, { memoryService });
    for (const d of toolDisposables) {
        context.subscriptions.push(d);
    }
    const participantDisposable = (0, cnogoParticipant_js_1.registerCnogoParticipant)(context, stateMachine, artifactManager, hookManager, budgetManager, handoffManager, sessionTracker, orchestratorService, agentRunner, dashboard, memoryService);
    context.subscriptions.push(participantDisposable);
    context.subscriptions.push(vscode.commands.registerCommand('cnogo.openDashboard', () => {
        dashboard.show();
    }));
    stateMachine.onTransition((from, to, feature) => {
        dashboard.update({ phase: to, feature });
        console.log(`cnogo: ${from} → ${to} (${feature})`);
    });
    console.log('cnogo-copilot activated');
}
function deactivate() {
    console.log('cnogo-copilot deactivated');
}
//# sourceMappingURL=extension.js.map
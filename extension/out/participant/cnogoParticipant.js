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
exports.registerCnogoParticipant = registerCnogoParticipant;
const vscode = __importStar(require("vscode"));
const commandRouter_js_1 = require("./commandRouter.js");
const followUpProvider_js_1 = require("./followUpProvider.js");
const responseStreamer_js_1 = require("./responseStreamer.js");
function registerCnogoParticipant(context, stateMachine, artifactManager, hookManager, budgetManager, handoffManager, sessionTracker, orchestratorService, agentRunner, dashboard, memoryService) {
    const deps = {
        stateMachine,
        artifactManager,
        hookManager,
        budgetManager,
        handoffManager,
        sessionTracker,
        orchestratorService,
        agentRunner,
        dashboard,
        memoryService,
    };
    const router = new commandRouter_js_1.CommandRouter(deps);
    const followUpProvider = new followUpProvider_js_1.FollowUpProvider(stateMachine);
    const participant = vscode.chat.createChatParticipant('meridian.workflow', async (request, context, stream, token) => {
        const streamer = new responseStreamer_js_1.ResponseStreamer(stream);
        try {
            if (request.command) {
                await router.handle(request.command, request.prompt, streamer, context, token);
            }
            else {
                streamer.heading('cnogo Workflow Engine');
                streamer.markdown('Use slash commands to navigate the SDLC workflow:\n\n');
                streamer.markdown('| Phase | Command | Description |\n');
                streamer.markdown('|-------|---------|-------------|\n');
                streamer.markdown('| Discuss | `/discuss <feature>` | Start feature discussion |\n');
                streamer.markdown('| Plan | `/plan <feature>` | Create implementation plan |\n');
                streamer.markdown('| Implement | `/implement <feature> <plan>` | Execute implementation |\n');
                streamer.markdown('| Verify | `/verify <feature>` | Run verification |\n');
                streamer.markdown('| Review | `/review` | Code review |\n');
                streamer.markdown('| Ship | `/ship` | Ship to production |\n');
                streamer.markdown('\n**Quick actions:** `/quick`, `/team`, `/spawn`, `/status`, `/graph`, `/resume`, `/sync`, `/debug`, `/init`, `/research`, `/doctor`\n');
                const phase = stateMachine.getPhase();
                const feature = stateMachine.getFeature();
                if (feature) {
                    streamer.markdown(`\n**Current:** Phase \`${phase}\`, Feature \`${feature}\`\n`);
                }
            }
        }
        catch (error) {
            streamer.error(`Error: ${error.message}`);
        }
        return {
            metadata: { command: request.command ?? '' },
        };
    });
    participant.followupProvider = followUpProvider;
    participant.iconPath = vscode.Uri.joinPath(context.extensionUri, 'icon.png');
    return participant;
}
//# sourceMappingURL=cnogoParticipant.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CommandRouter = void 0;
const discussHandler_js_1 = require("./handlers/discussHandler.js");
const planHandler_js_1 = require("./handlers/planHandler.js");
const implementHandler_js_1 = require("./handlers/implementHandler.js");
const verifyHandler_js_1 = require("./handlers/verifyHandler.js");
const reviewHandler_js_1 = require("./handlers/reviewHandler.js");
const shipHandler_js_1 = require("./handlers/shipHandler.js");
const teamHandler_js_1 = require("./handlers/teamHandler.js");
const lifecycleHandlers_js_1 = require("./handlers/lifecycleHandlers.js");
const researchHandler_js_1 = require("./handlers/researchHandler.js");
const doctorHandler_js_1 = require("./handlers/doctorHandler.js");
class CommandRouter {
    handlers = new Map();
    deps;
    constructor(deps) {
        this.deps = deps;
        this.registerHandlers();
    }
    async handle(command, args, streamer, context, token) {
        const handler = this.handlers.get(command);
        if (!handler) {
            streamer.error(`Unknown command: /${command}`);
            return;
        }
        await handler(args, streamer, context, token);
    }
    registerHandlers() {
        const d = this.deps;
        this.handlers.set('discuss', (a, s, c, t) => (0, discussHandler_js_1.handleDiscuss)(d, a, s, c, t));
        this.handlers.set('plan', (a, s, c, t) => (0, planHandler_js_1.handlePlan)(d, a, s, c, t));
        this.handlers.set('implement', (a, s, c, t) => (0, implementHandler_js_1.handleImplement)(d, a, s, c, t));
        this.handlers.set('verify', (a, s, c, t) => (0, verifyHandler_js_1.handleVerify)(d, a, s, c, t));
        this.handlers.set('review', (a, s, c, t) => (0, reviewHandler_js_1.handleReview)(d, a, s, c, t));
        this.handlers.set('ship', (a, s, c, t) => (0, shipHandler_js_1.handleShip)(d, a, s, c, t));
        this.handlers.set('quick', (a, s, c, t) => (0, lifecycleHandlers_js_1.handleQuick)(d, a, s, c, t));
        this.handlers.set('team', (a, s, c, t) => (0, teamHandler_js_1.handleTeam)(d, a, s, c, t));
        this.handlers.set('spawn', (a, s, c, t) => (0, lifecycleHandlers_js_1.handleSpawn)(d, a, s, c, t));
        this.handlers.set('status', (a, s, c, t) => (0, lifecycleHandlers_js_1.handleStatus)(d, a, s, c, t));
        this.handlers.set('graph', (a, s, c, t) => (0, lifecycleHandlers_js_1.handleGraph)(d, a, s, c, t));
        this.handlers.set('resume', (a, s, c, t) => (0, lifecycleHandlers_js_1.handleResume)(d, a, s, c, t));
        this.handlers.set('sync', (a, s, c, t) => (0, lifecycleHandlers_js_1.handleSync)(d, a, s, c, t));
        this.handlers.set('debug', (a, s, c, t) => (0, lifecycleHandlers_js_1.handleDebug)(d, a, s, c, t));
        this.handlers.set('init', (a, s, c, t) => (0, lifecycleHandlers_js_1.handleInit)(d, a, s, c, t));
        this.handlers.set('research', (a, s, c, t) => (0, researchHandler_js_1.handleResearch)(d, a, s, c, t));
        this.handlers.set('doctor', (a, s, c, t) => (0, doctorHandler_js_1.handleDoctor)(d, a, s, c, t));
    }
}
exports.CommandRouter = CommandRouter;
//# sourceMappingURL=commandRouter.js.map
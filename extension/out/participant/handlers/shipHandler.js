"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleShip = handleShip;
const phase_js_1 = require("../utils/phase.js");
const memoryHelper_js_1 = require("../utils/memoryHelper.js");
async function handleShip(deps, _args, streamer, _context, _token) {
    const feature = deps.stateMachine.getFeature();
    if (!feature) {
        streamer.error('No active feature. Run /review first.');
        return;
    }
    if (!await (0, phase_js_1.transitionPhase)(deps, 'ship', feature, streamer))
        return;
    const syncResult = await (0, memoryHelper_js_1.memory)(deps, 'sync', {});
    await (0, memoryHelper_js_1.memory)(deps, 'phase-set', { feature, phase: 'ship' });
    const activeRun = await deps.orchestratorService.getActiveRun(feature);
    if (activeRun) {
        try {
            await deps.orchestratorService.logEvent({
                runId: activeRun.id,
                eventType: 'ship_completed',
                agentName: 'meridian-orchestrator',
                data: { feature },
            });
            await deps.orchestratorService.completeRun({
                runId: activeRun.id,
                status: 'completed',
                metadata: { closedBy: 'ship' },
            });
        }
        catch {
            // Best-effort run finalization; shipping flow continues.
        }
    }
    const context = await deps.artifactManager.read(feature, 'CONTEXT');
    if (context) {
        await deps.artifactManager.write(feature, 'CONTEXT', {
            ...context,
            status: 'shipped',
        });
    }
    streamer.heading(`Shipping: ${feature}`);
    streamer.markdown('Memory export/sync executed and feature phase advanced to ship.\n\n');
    streamer.code('json', JSON.stringify(syncResult, null, 2));
    streamer.progress('Ship flow completed');
    await deps.stateMachine.transition('idle');
}
//# sourceMappingURL=shipHandler.js.map
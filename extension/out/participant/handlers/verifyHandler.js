"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleVerify = handleVerify;
const arguments_js_1 = require("../utils/arguments.js");
const phase_js_1 = require("../utils/phase.js");
const memoryHelper_js_1 = require("../utils/memoryHelper.js");
const planUtils_js_1 = require("../utils/planUtils.js");
const commands_js_1 = require("../utils/commands.js");
async function handleVerify(deps, args, streamer, _context, _token) {
    const parts = args.trim().split(/\s+/).filter(Boolean);
    const currentFeature = deps.stateMachine.getFeature();
    let targetFeature = currentFeature;
    let planToken;
    if (parts.length > 0) {
        if ((0, arguments_js_1.isValidFeatureSlug)(parts[0])) {
            targetFeature = parts[0];
            planToken = parts[1];
        }
        else if (/^\d+$/.test(parts[0]) && currentFeature) {
            planToken = parts[0];
        }
        else {
            streamer.error('Usage: /verify <feature-slug> [plan-number]');
            return;
        }
    }
    if (!targetFeature || !(0, arguments_js_1.isValidFeatureSlug)(targetFeature)) {
        streamer.error('Usage: /verify <feature-slug> [plan-number]');
        return;
    }
    let planNumber;
    if (planToken) {
        const parsed = (0, arguments_js_1.parsePlanNumber)(planToken);
        if (parsed === null) {
            streamer.error('Invalid plan number. Use an integer between 1 and 99.');
            return;
        }
        planNumber = parsed;
    }
    else {
        planNumber = await (0, planUtils_js_1.detectLatestPlanNumber)(deps.artifactManager, targetFeature) ?? 1;
    }
    if (!await (0, phase_js_1.transitionPhase)(deps, 'verify', targetFeature, streamer, { guardPlanNumber: planNumber }))
        return;
    const workspaceRoot = (0, phase_js_1.getWorkspaceRoot)();
    const plan = await deps.artifactManager.read(targetFeature, 'PLAN', planNumber);
    const commands = new Set();
    if (plan) {
        for (const task of plan.tasks) {
            for (const cmd of task.verify) {
                commands.add(cmd);
            }
        }
    }
    if (commands.size === 0) {
        commands.add('npm test --silent');
    }
    const evidence = [];
    for (const cmd of commands) {
        const result = await (0, commands_js_1.runCommand)(cmd, workspaceRoot);
        evidence.push({
            command: result.command,
            result: result.result,
            output: result.output,
        });
    }
    const pass = evidence.every((entry) => entry.result === 'pass');
    const verifyArtifact = {
        schemaVersion: 2,
        feature: targetFeature,
        generatedAt: new Date().toISOString(),
        result: pass ? 'pass' : 'fail',
        evidence,
    };
    const writeResult = await deps.artifactManager.write(targetFeature, 'VERIFY', verifyArtifact);
    if (!writeResult.ok) {
        streamer.error(`Failed to write VERIFY artifact: ${writeResult.errors?.join('; ')}`);
        return;
    }
    await (0, memoryHelper_js_1.memory)(deps, 'phase-set', { feature: targetFeature, phase: 'verify' });
    streamer.heading(`Verifying: ${targetFeature}`);
    streamer.markdown(`Plan ${String(planNumber).padStart(2, '0')} — executed ${evidence.length} verify command(s). Result: **${verifyArtifact.result.toUpperCase()}**\n\n`);
    streamer.artifact('VERIFY', 'Wrote VERIFICATION.json with command evidence');
    streamer.progress('Verification completed');
}
//# sourceMappingURL=verifyHandler.js.map
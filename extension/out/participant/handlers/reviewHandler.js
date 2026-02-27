"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleReview = handleReview;
const phase_js_1 = require("../utils/phase.js");
const memoryHelper_js_1 = require("../utils/memoryHelper.js");
async function handleReview(deps, _args, streamer, _context, _token) {
    const feature = deps.stateMachine.getFeature();
    if (!feature) {
        streamer.error('No active feature. Run /verify first.');
        return;
    }
    if (!await (0, phase_js_1.transitionPhase)(deps, 'review', feature, streamer))
        return;
    const verify = await deps.artifactManager.read(feature, 'VERIFY');
    if (!verify) {
        streamer.error('Missing VERIFY artifact. Run /verify first.');
        return;
    }
    const passed = verify.result === 'pass';
    /**
     * Automated review artifact: pass/fail verdict based on verify command results.
     * This is not a human code review — it reflects whether the automated checks passed.
     */
    const review = {
        schemaVersion: 2,
        feature,
        generatedAt: new Date().toISOString(),
        stage1: {
            status: passed ? 'pass' : 'fail',
            findings: passed
                ? []
                : [{ file: 'N/A', severity: 'error', message: 'Verification failed; fix failing checks before ship.' }],
        },
        stage2: {
            status: passed ? 'pass' : 'fail',
            score: passed ? 12 : 4,
            findings: [],
        },
        decision: passed ? 'pass' : 'fail',
        blockingReasons: passed ? [] : ['Verification checks failed'],
    };
    const writeResult = await deps.artifactManager.write(feature, 'REVIEW', review);
    if (!writeResult.ok) {
        streamer.error(`Failed to write REVIEW artifact: ${writeResult.errors?.join('; ')}`);
        return;
    }
    await (0, memoryHelper_js_1.memory)(deps, 'phase-set', { feature, phase: 'review' });
    streamer.heading(`Reviewing: ${feature}`);
    streamer.markdown(`Review decision: **${review.decision.toUpperCase()}**\n\n`);
    streamer.artifact('REVIEW', 'Wrote REVIEW.json');
    streamer.progress('Review completed');
}
//# sourceMappingURL=reviewHandler.js.map
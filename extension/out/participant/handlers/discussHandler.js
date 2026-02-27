"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleDiscuss = handleDiscuss;
const arguments_js_1 = require("../utils/arguments.js");
const phase_js_1 = require("../utils/phase.js");
const memoryHelper_js_1 = require("../utils/memoryHelper.js");
const agentOutput_js_1 = require("../utils/agentOutput.js");
function buildDiscussPlannerPrompt(feature, title, epicId) {
    return [
        `Create discussion output for feature "${feature}" with title "${title}".`,
        `The feature epic memory id is ${epicId}.`,
        '',
        'Return JSON only (no prose) with this shape:',
        '{',
        '  "decisions": [{"question":"...", "answer":"...", "rationale":"..."}],',
        '  "requirements": ["..."],',
        '  "constraints": ["..."],',
        '  "outOfScope": ["..."]',
        '}',
        '',
        'Rules:',
        '1. Keep each list concise and actionable.',
        '2. If uncertain, return empty arrays instead of placeholders.',
        '3. Never include markdown fences.',
    ].join('\n');
}
async function handleDiscuss(deps, args, streamer, _context, token) {
    const { feature, rest } = (0, arguments_js_1.parseFeatureArgs)(args);
    if (!feature) {
        streamer.error('Usage: /discuss <feature-slug> [title]');
        return;
    }
    if (!(0, arguments_js_1.isValidFeatureSlug)(feature)) {
        streamer.error('Invalid feature slug. Use only letters, numbers, ".", "_" or "-".');
        return;
    }
    if (!await (0, phase_js_1.transitionPhase)(deps, 'discuss', feature, streamer))
        return;
    const title = rest.trim() || `Feature: ${feature}`;
    let run = null;
    let trackerSessionId = null;
    let orchestratorSessionId = null;
    let failed = false;
    let failureMessage = '';
    try {
        run = await deps.orchestratorService.ensureRun({
            feature,
            mode: 'solo',
            command: 'discuss',
            metadata: { feature, title },
        });
        trackerSessionId = deps.sessionTracker.startSession('meridian-orchestrator', feature, run.id);
        const orchestratorSession = await deps.orchestratorService.startAgentSession({
            runId: run.id,
            agentName: 'meridian-orchestrator',
            capability: 'discuss',
            taskId: feature,
            state: 'working',
            metadata: { feature, title },
        });
        orchestratorSessionId = orchestratorSession.id;
        await deps.orchestratorService.logEvent({
            runId: run.id,
            sessionId: orchestratorSessionId,
            agentName: 'meridian-orchestrator',
            eventType: 'discuss_started',
            data: { feature, title },
        });
        const epicId = await (0, memoryHelper_js_1.ensureEpic)(deps, feature, title);
        await (0, memoryHelper_js_1.memory)(deps, 'phase-set', { feature, phase: 'discuss' });
        let plannerFallbackReason = null;
        let discussionDraft = {
            decisions: [],
            requirements: [],
            constraints: [],
            outOfScope: [],
        };
        const plannerSession = await deps.orchestratorService.startAgentSession({
            runId: run.id,
            agentName: 'meridian-planner',
            capability: 'discuss',
            taskId: feature,
            parentAgent: 'meridian-orchestrator',
            state: 'working',
            metadata: { feature, title, epicId },
        });
        try {
            const plannerResult = await deps.agentRunner.run({
                agentName: 'meridian-planner',
                task: buildDiscussPlannerPrompt(feature, title, epicId),
                context: {
                    feature,
                    title,
                    epicId,
                    runId: run.id,
                },
                strictToolAvailability: true,
            }, token);
            if (!plannerResult.ok) {
                throw new Error(plannerResult.error ?? 'planner execution failed');
            }
            discussionDraft = (0, agentOutput_js_1.parseDiscussDraft)(plannerResult.text);
            await deps.orchestratorService.completeAgentSession({
                sessionId: plannerSession.id,
                state: 'done',
                metadata: {
                    model: plannerResult.model,
                    turns: plannerResult.turns,
                    toolCalls: plannerResult.toolCalls,
                    invokedTools: plannerResult.invokedTools,
                },
            });
            await deps.orchestratorService.logEvent({
                runId: run.id,
                sessionId: plannerSession.id,
                agentName: 'meridian-planner',
                eventType: 'discuss_agent_completed',
                data: {
                    turns: plannerResult.turns,
                    toolCalls: plannerResult.toolCalls,
                },
            });
        }
        catch (error) {
            plannerFallbackReason = error instanceof Error ? error.message : String(error);
            try {
                await deps.orchestratorService.completeAgentSession({
                    sessionId: plannerSession.id,
                    state: 'failed',
                    metadata: {
                        error: plannerFallbackReason,
                        fallback: 'deterministic-discuss-artifact',
                    },
                });
            }
            catch {
                // Best-effort telemetry for planner fallback.
            }
            try {
                await deps.orchestratorService.logEvent({
                    runId: run.id,
                    sessionId: plannerSession.id,
                    agentName: 'meridian-planner',
                    eventType: 'discuss_agent_fallback',
                    level: 'warn',
                    data: {
                        error: plannerFallbackReason,
                    },
                });
            }
            catch {
                // Best-effort telemetry for planner fallback.
            }
        }
        const contextArtifact = {
            schemaVersion: 2,
            feature,
            title,
            discussedAt: new Date().toISOString(),
            memoryEpicId: epicId,
            status: 'discussed',
            decisions: discussionDraft.decisions,
            requirements: discussionDraft.requirements,
            constraints: discussionDraft.constraints,
            outOfScope: discussionDraft.outOfScope,
        };
        const writeResult = await deps.artifactManager.write(feature, 'CONTEXT', contextArtifact);
        if (!writeResult.ok) {
            streamer.error(`Failed to write CONTEXT artifact: ${writeResult.errors?.join('; ')}`);
            failed = true;
            failureMessage = `Failed to write CONTEXT artifact: ${writeResult.errors?.join('; ')}`;
            return;
        }
        await deps.orchestratorService.logEvent({
            runId: run.id,
            sessionId: orchestratorSessionId,
            agentName: 'meridian-orchestrator',
            eventType: 'discuss_completed',
            data: { feature, epicId },
        });
        streamer.heading(`Discussing: ${feature}`);
        streamer.markdown(`Run: \`${run.id}\`\n`);
        streamer.markdown(`Epic created/loaded: \`${epicId}\`\n\n`);
        if (plannerFallbackReason) {
            streamer.markdown(`Planner agent fallback used: ${plannerFallbackReason}\n\n`);
        }
        streamer.artifact('CONTEXT', 'Created CONTEXT.json with epic linkage');
        streamer.progress('Discussion context initialized');
    }
    catch (error) {
        failed = true;
        failureMessage = error instanceof Error ? error.message : String(error);
        if (run) {
            try {
                await deps.orchestratorService.logEvent({
                    runId: run.id,
                    sessionId: orchestratorSessionId ?? '',
                    agentName: 'meridian-orchestrator',
                    eventType: 'discuss_failed',
                    level: 'error',
                    data: { error: failureMessage },
                });
            }
            catch {
                // Best-effort telemetry.
            }
        }
        throw error;
    }
    finally {
        if (run) {
            try {
                if (failed) {
                    if (trackerSessionId)
                        deps.sessionTracker.markStalled(trackerSessionId);
                    if (orchestratorSessionId) {
                        await deps.orchestratorService.completeAgentSession({
                            sessionId: orchestratorSessionId,
                            state: 'failed',
                            metadata: { error: failureMessage },
                        });
                    }
                    await deps.orchestratorService.completeRun({
                        runId: run.id,
                        status: 'failed',
                        metadata: { error: failureMessage },
                    });
                }
                else {
                    if (trackerSessionId)
                        deps.sessionTracker.completeSession(trackerSessionId);
                    if (orchestratorSessionId) {
                        await deps.orchestratorService.completeAgentSession({
                            sessionId: orchestratorSessionId,
                            state: 'done',
                            metadata: { feature, title },
                        });
                    }
                    await deps.orchestratorService.completeRun({
                        runId: run.id,
                        status: 'completed',
                        metadata: { feature, title },
                    });
                }
            }
            catch {
                // Never mask main command result with telemetry failures.
            }
        }
    }
}
//# sourceMappingURL=discussHandler.js.map
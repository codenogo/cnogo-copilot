"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handlePlan = handlePlan;
const arguments_js_1 = require("../utils/arguments.js");
const phase_js_1 = require("../utils/phase.js");
const memoryHelper_js_1 = require("../utils/memoryHelper.js");
const planUtils_js_1 = require("../utils/planUtils.js");
const agentOutput_js_1 = require("../utils/agentOutput.js");
function buildPlannerTaskPrompt(feature, planNumber, context) {
    return [
        `Create a concrete implementation plan for feature "${feature}" (plan ${String(planNumber).padStart(2, '0')}).`,
        'Use the context payload below and return JSON only.',
        '',
        'Context payload:',
        JSON.stringify({
            title: context.title,
            decisions: context.decisions,
            requirements: context.requirements,
            constraints: context.constraints,
            outOfScope: context.outOfScope,
            memoryEpicId: context.memoryEpicId,
            planNumber: String(planNumber).padStart(2, '0'),
        }, null, 2),
        '',
        'Return JSON with this shape:',
        '{',
        '  "tasks": [',
        '    {',
        '      "name": "...",',
        '      "action": "...",',
        '      "files": ["path/to/file.ts"],',
        '      "verify": ["npm test --silent"],',
        '      "blockedBy": [1],',
        '      "tdd": {',
        '        "required": true,',
        '        "failingVerify": ["npm test --silent"],',
        '        "passingVerify": ["npm test --silent"],',
        '        "reason": "..."',
        '      }',
        '    }',
        '  ]',
        '}',
        '',
        'Rules:',
        '1. Maximum 3 tasks.',
        '2. Every task must include at least one verify command.',
        '3. Use explicit file paths; avoid broad wildcards.',
        '4. blockedBy uses 1-based task indices.',
        '5. Never include markdown fences or explanatory prose.',
    ].join('\n');
}
async function handlePlan(deps, args, streamer, _context, token) {
    const parts = args.trim().split(/\s+/).filter(Boolean);
    const feature = parts[0] || deps.stateMachine.getFeature();
    const planNumber = (0, arguments_js_1.parsePlanNumber)(parts[1]);
    if (!feature || !(0, arguments_js_1.isValidFeatureSlug)(feature)) {
        streamer.error('Usage: /plan <feature-slug> [plan-number]');
        return;
    }
    if (planNumber === null) {
        streamer.error('Invalid plan number. Use an integer between 1 and 99.');
        return;
    }
    const context = await deps.artifactManager.read(feature, 'CONTEXT');
    if (!context) {
        streamer.error(`Missing CONTEXT artifact for ${feature}. Run /discuss first.`);
        return;
    }
    if (!await (0, phase_js_1.transitionPhase)(deps, 'plan', feature, streamer))
        return;
    let run = null;
    let trackerSessionId = null;
    let orchestratorSessionId = null;
    let failed = false;
    let failureMessage = '';
    try {
        run = await deps.orchestratorService.ensureRun({
            feature,
            mode: 'solo',
            command: 'plan',
            metadata: { feature, planNumber },
        });
        trackerSessionId = deps.sessionTracker.startSession('meridian-orchestrator', feature, run.id);
        const orchestratorSession = await deps.orchestratorService.startAgentSession({
            runId: run.id,
            agentName: 'meridian-orchestrator',
            capability: 'plan',
            taskId: `${feature}:${String(planNumber).padStart(2, '0')}`,
            state: 'working',
            metadata: { feature, planNumber },
        });
        orchestratorSessionId = orchestratorSession.id;
        await deps.orchestratorService.logEvent({
            runId: run.id,
            sessionId: orchestratorSessionId,
            agentName: 'meridian-orchestrator',
            eventType: 'plan_started',
            data: { feature, planNumber },
        });
        const existingPlan = await deps.artifactManager.read(feature, 'PLAN', planNumber);
        let planArtifact;
        let createdTasks = 0;
        let wrotePlan = false;
        let plannerFallbackReason = null;
        let dependencyEdgesCreated = 0;
        let dependencyEdgesRemoved = 0;
        let dependencyEdgesSkipped = 0;
        let dependencyWarnings = [];
        const planIssueTitle = `Plan ${String(planNumber).padStart(2, '0')}: ${context.title}`;
        let memoryPlanId;
        if (existingPlan) {
            if (!existingPlan.memoryPlanId) {
                throw new Error(`PLAN artifact ${String(planNumber).padStart(2, '0')} is missing required memoryPlanId. Regenerate this plan.`);
            }
            if (existingPlan.memoryEpicId !== context.memoryEpicId) {
                throw new Error(`PLAN artifact epic mismatch (expected ${context.memoryEpicId}, got ${existingPlan.memoryEpicId}). Regenerate this plan.`);
            }
            memoryPlanId = await (0, memoryHelper_js_1.ensurePlan)(deps, feature, planNumber, context.memoryEpicId, planIssueTitle);
            const ensured = await (0, planUtils_js_1.ensurePlanTaskMemoryLinks)(deps, feature, planNumber, memoryPlanId, {
                ...existingPlan,
                memoryPlanId,
            });
            planArtifact = ensured.plan;
            createdTasks = ensured.created;
            if (createdTasks > 0 || planArtifact.memoryPlanId !== existingPlan.memoryPlanId) {
                const rewrite = await deps.artifactManager.write(feature, 'PLAN', planArtifact, planNumber);
                if (!rewrite.ok) {
                    streamer.error(`Failed to update PLAN artifact: ${rewrite.errors?.join('; ')}`);
                    failed = true;
                    failureMessage = `Failed to update PLAN artifact: ${rewrite.errors?.join('; ')}`;
                    return;
                }
                wrotePlan = true;
            }
        }
        else {
            memoryPlanId = await (0, memoryHelper_js_1.ensurePlan)(deps, feature, planNumber, context.memoryEpicId, planIssueTitle);
            let taskSeeds = await (0, planUtils_js_1.createDefaultPlanTasks)(feature);
            const plannerSession = await deps.orchestratorService.startAgentSession({
                runId: run.id,
                agentName: 'meridian-planner',
                capability: 'plan',
                taskId: `${feature}:${String(planNumber).padStart(2, '0')}`,
                parentAgent: 'meridian-orchestrator',
                state: 'working',
                metadata: { feature, planNumber },
            });
            try {
                const plannerResult = await deps.agentRunner.run({
                    agentName: 'meridian-planner',
                    task: buildPlannerTaskPrompt(feature, planNumber, context),
                    context: {
                        feature,
                        planNumber,
                        runId: run.id,
                        memoryEpicId: context.memoryEpicId,
                        memoryPlanId,
                    },
                    strictToolAvailability: true,
                }, token);
                if (!plannerResult.ok) {
                    throw new Error(plannerResult.error ?? 'planner execution failed');
                }
                const payload = (0, agentOutput_js_1.extractJsonPayload)(plannerResult.text);
                taskSeeds = (0, planUtils_js_1.normalizePlanTaskSeeds)(payload, feature);
                await deps.orchestratorService.completeAgentSession({
                    sessionId: plannerSession.id,
                    state: 'done',
                    metadata: {
                        model: plannerResult.model,
                        turns: plannerResult.turns,
                        toolCalls: plannerResult.toolCalls,
                        invokedTools: plannerResult.invokedTools,
                        generatedTasks: taskSeeds.length,
                    },
                });
                await deps.orchestratorService.logEvent({
                    runId: run.id,
                    sessionId: plannerSession.id,
                    agentName: 'meridian-planner',
                    eventType: 'plan_agent_completed',
                    data: {
                        turns: plannerResult.turns,
                        toolCalls: plannerResult.toolCalls,
                        taskCount: taskSeeds.length,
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
                            fallback: 'deterministic-plan-task-seed',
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
                        eventType: 'plan_agent_fallback',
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
            planArtifact = await (0, planUtils_js_1.generatePlanArtifact)(deps, feature, planNumber, context.memoryEpicId, memoryPlanId, taskSeeds);
            const writeResult = await deps.artifactManager.write(feature, 'PLAN', planArtifact, planNumber);
            if (!writeResult.ok) {
                streamer.error(`Failed to write PLAN artifact: ${writeResult.errors?.join('; ')}`);
                failed = true;
                failureMessage = `Failed to write PLAN artifact: ${writeResult.errors?.join('; ')}`;
                return;
            }
            wrotePlan = true;
            createdTasks = planArtifact.tasks.length;
        }
        const dependencySync = await (0, planUtils_js_1.syncPlanTaskDependencies)(deps, planArtifact);
        dependencyEdgesCreated = dependencySync.created;
        dependencyEdgesRemoved = dependencySync.removed;
        dependencyEdgesSkipped = dependencySync.skipped;
        dependencyWarnings = dependencySync.warnings;
        await (0, memoryHelper_js_1.memory)(deps, 'phase-set', { feature, phase: 'plan' });
        await deps.artifactManager.write(feature, 'CONTEXT', { ...context, status: 'planned' });
        await deps.orchestratorService.logEvent({
            runId: run.id,
            sessionId: orchestratorSessionId,
            agentName: 'meridian-orchestrator',
            eventType: 'plan_completed',
            data: {
                feature,
                planNumber,
                taskCount: planArtifact.tasks.length,
                createdTasks,
                dependencyEdgesCreated,
                dependencyEdgesRemoved,
                dependencyEdgesSkipped,
            },
        });
        streamer.heading(`Planning: ${feature}`);
        streamer.markdown(`Run: \`${run.id}\`\n`);
        streamer.markdown(`Plan ${String(planNumber).padStart(2, '0')} ready with ${planArtifact.tasks.length} task(s). `
            + `Memory tasks created this run: ${createdTasks}. `
            + `${wrotePlan ? 'Artifact written.' : 'Existing artifact reused.'}\n\n`);
        streamer.markdown(`Memory plan issue: \`${planArtifact.memoryPlanId}\`\n\n`);
        streamer.markdown(`Dependency edges synced: created ${dependencyEdgesCreated}, removed ${dependencyEdgesRemoved}, already present ${dependencyEdgesSkipped}.\n\n`);
        if (dependencyWarnings.length > 0) {
            streamer.markdown('Dependency warnings:\n');
            for (const warning of dependencyWarnings) {
                streamer.markdown(`- ${warning}\n`);
            }
            streamer.markdown('\n');
        }
        if (plannerFallbackReason) {
            streamer.markdown(`Planner agent fallback used: ${plannerFallbackReason}\n\n`);
        }
        for (const task of planArtifact.tasks) {
            streamer.markdown(`- ${task.memoryId}: ${task.name}\n`);
        }
        streamer.artifact('PLAN', `Wrote ${String(planNumber).padStart(2, '0')}-PLAN.json`);
        streamer.progress('Plan generated and memory tasks created');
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
                    eventType: 'plan_failed',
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
                            metadata: { feature, planNumber },
                        });
                    }
                    await deps.orchestratorService.completeRun({
                        runId: run.id,
                        status: 'completed',
                        metadata: { feature, planNumber },
                    });
                }
            }
            catch {
                // Never mask command result with telemetry failures.
            }
        }
    }
}
//# sourceMappingURL=planHandler.js.map
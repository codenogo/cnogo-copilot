"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleImplement = handleImplement;
const arguments_js_1 = require("../utils/arguments.js");
const phase_js_1 = require("../utils/phase.js");
const memoryHelper_js_1 = require("../utils/memoryHelper.js");
const DONE_STATES = new Set(['done_by_worker', 'verified', 'closed', 'ready_to_close']);
function buildImplementerTaskPrompt(feature, planNumber, runId, taskIndex, task) {
    const actor = `impl-${runId}-t${String(taskIndex + 1).padStart(2, '0')}-a1`;
    const payload = {
        feature,
        planNumber,
        runId,
        taskId: task.memoryId,
        taskName: task.name,
        action: task.action,
        files: task.files,
        verify: task.verify,
        blockedBy: task.blockedBy,
        microSteps: task.microSteps ?? [],
        tdd: task.tdd,
        actor,
    };
    return [
        `Execute implementation task ${task.memoryId} for feature ${feature}.`,
        'Strict lifecycle requirements:',
        `1. Call memory_claim with { "id": "${task.memoryId}", "actor": "${actor}" }`,
        '2. Implement only the listed files and satisfy the task action',
        '3. Run all verify commands and include evidence in your response',
        `4. Call memory_report_done with { "id": "${task.memoryId}", "actor": "${actor}" }`,
        `5. Emit TASK_DONE: [${task.memoryId}]`,
        '',
        'Task payload (JSON):',
        JSON.stringify(payload, null, 2),
    ].join('\n');
}
function taskActor(runId, taskIndex) {
    return `impl-${runId}-t${String(taskIndex + 1).padStart(2, '0')}-a1`;
}
function createSummary(feature, planNumber, runId, status, tasks) {
    return {
        schemaVersion: 2,
        feature,
        planNumber,
        runId,
        generatedAt: new Date().toISOString(),
        status,
        tasks,
    };
}
async function handleImplement(deps, args, streamer, _context, token) {
    const parts = args.trim().split(/\s+/).filter(Boolean);
    const feature = parts[0] || deps.stateMachine.getFeature();
    const planNumber = (0, arguments_js_1.parsePlanNumber)(parts[1]);
    if (!feature || !(0, arguments_js_1.isValidFeatureSlug)(feature)) {
        streamer.error('Usage: /implement <feature-slug> [plan-number]');
        return;
    }
    if (planNumber === null) {
        streamer.error('Invalid plan number. Use an integer between 1 and 99.');
        return;
    }
    const plan = await deps.artifactManager.read(feature, 'PLAN', planNumber);
    if (!plan) {
        streamer.error(`Missing PLAN artifact for ${feature} plan ${planNumber}. Run /plan first.`);
        return;
    }
    if (!await (0, phase_js_1.transitionPhase)(deps, 'implement', feature, streamer, { guardPlanNumber: planNumber }))
        return;
    const runId = `impl-${Date.now().toString(36)}`;
    let run = null;
    let trackerSessionId = null;
    let orchestratorSessionId = null;
    let failed = false;
    let failureMessage = '';
    try {
        run = await deps.orchestratorService.ensureRun({
            runId,
            feature,
            mode: 'solo',
            command: 'implement',
            metadata: {
                feature,
                planNumber,
                taskCount: plan.tasks.length,
            },
        });
        trackerSessionId = deps.sessionTracker.startSession('meridian-orchestrator', feature, run.id);
        const orchestratorSession = await deps.orchestratorService.startAgentSession({
            runId: run.id,
            agentName: 'meridian-orchestrator',
            capability: 'implement',
            taskId: `${feature}:${String(planNumber).padStart(2, '0')}`,
            state: 'working',
            metadata: {
                feature,
                planNumber,
            },
        });
        orchestratorSessionId = orchestratorSession.id;
        await deps.orchestratorService.logEvent({
            runId: run.id,
            sessionId: orchestratorSessionId,
            agentName: 'meridian-orchestrator',
            eventType: 'implement_started',
            data: {
                feature,
                planNumber,
                taskCount: plan.tasks.length,
            },
        });
        await (0, memoryHelper_js_1.memory)(deps, 'phase-set', { feature, phase: 'implement' });
        const taskResults = [];
        const taskRuns = [];
        let taskFailure = null;
        for (const [index, task] of plan.tasks.entries()) {
            const actor = taskActor(run.id, index);
            const workerSession = await deps.orchestratorService.startAgentSession({
                runId: run.id,
                agentName: 'meridian-implementer',
                capability: 'implement',
                taskId: task.memoryId,
                parentAgent: 'meridian-orchestrator',
                state: 'working',
                metadata: {
                    feature,
                    planNumber,
                    actor,
                    files: task.files,
                    verify: task.verify,
                },
            });
            await deps.orchestratorService.logEvent({
                runId: run.id,
                sessionId: workerSession.id,
                agentName: 'meridian-implementer',
                eventType: 'implement_task_started',
                data: {
                    issueId: task.memoryId,
                    actor,
                    index,
                },
            });
            let runResult = null;
            try {
                runResult = await deps.agentRunner.run({
                    agentName: 'meridian-implementer',
                    task: buildImplementerTaskPrompt(feature, planNumber, run.id, index, task),
                    context: {
                        feature,
                        planNumber,
                        runId: run.id,
                        taskId: task.memoryId,
                        actor,
                        files: task.files,
                        verify: task.verify,
                        blockedBy: task.blockedBy,
                    },
                    strictToolAvailability: true,
                }, token);
                if (!runResult.ok) {
                    throw new Error(runResult.error ?? `implementer failed for ${task.memoryId}`);
                }
                const issue = await (0, memoryHelper_js_1.memory)(deps, 'show', { id: task.memoryId });
                const issueState = typeof issue.state === 'string' ? issue.state : '';
                if (!DONE_STATES.has(issueState)) {
                    throw new Error(`Task ${task.memoryId} did not reach done state (state=${issueState || 'unknown'})`);
                }
                taskResults.push({
                    taskId: task.memoryId,
                    title: task.name,
                    state: 'done',
                    attempt: 1,
                    actor,
                    worktree: null,
                });
                taskRuns.push({
                    issueId: task.memoryId,
                    model: `${runResult.model.vendor}/${runResult.model.family}`,
                    turns: runResult.turns,
                    toolCalls: runResult.toolCalls,
                });
                await deps.orchestratorService.completeAgentSession({
                    sessionId: workerSession.id,
                    state: 'done',
                    metadata: {
                        actor,
                        turns: runResult.turns,
                        toolCalls: runResult.toolCalls,
                        model: runResult.model,
                        invokedTools: runResult.invokedTools,
                        missingTools: runResult.missingTools,
                        emittedTaskDoneMarker: runResult.text.includes(`TASK_DONE: [${task.memoryId}]`),
                        issueState,
                    },
                });
                await deps.orchestratorService.logEvent({
                    runId: run.id,
                    sessionId: workerSession.id,
                    agentName: 'meridian-implementer',
                    eventType: 'implement_task_completed',
                    data: {
                        issueId: task.memoryId,
                        actor,
                        turns: runResult.turns,
                        toolCalls: runResult.toolCalls,
                        issueState,
                    },
                });
            }
            catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                taskFailure = {
                    issueId: task.memoryId,
                    message,
                };
                taskResults.push({
                    taskId: task.memoryId,
                    title: task.name,
                    state: 'failed',
                    attempt: 1,
                    actor,
                    worktree: null,
                });
                try {
                    await deps.orchestratorService.completeAgentSession({
                        sessionId: workerSession.id,
                        state: 'failed',
                        metadata: {
                            actor,
                            error: message,
                            turns: runResult?.turns ?? 0,
                            toolCalls: runResult?.toolCalls ?? 0,
                        },
                    });
                }
                catch {
                    // Best-effort task session failure update.
                }
                try {
                    await deps.orchestratorService.logEvent({
                        runId: run.id,
                        sessionId: workerSession.id,
                        agentName: 'meridian-implementer',
                        eventType: 'implement_task_failed',
                        level: 'error',
                        data: {
                            issueId: task.memoryId,
                            actor,
                            error: message,
                        },
                    });
                }
                catch {
                    // Best-effort task failure telemetry.
                }
                break;
            }
        }
        if (taskFailure) {
            for (let i = taskResults.length; i < plan.tasks.length; i += 1) {
                const remainingTask = plan.tasks[i];
                taskResults.push({
                    taskId: remainingTask.memoryId,
                    title: remainingTask.name,
                    state: 'skipped',
                    attempt: 1,
                    actor: taskActor(run.id, i),
                    worktree: null,
                });
            }
            const failedSummary = createSummary(feature, planNumber, run.id, 'failed', taskResults);
            const failedWrite = await deps.artifactManager.write(feature, 'SUMMARY', failedSummary, planNumber);
            if (!failedWrite.ok) {
                throw new Error(`Implementation failed for ${taskFailure.issueId}: ${taskFailure.message}. Failed to write SUMMARY artifact: ${failedWrite.errors?.join('; ')}`);
            }
            streamer.heading(`Implementing: ${feature}`);
            streamer.markdown(`Task \`${taskFailure.issueId}\` failed: ${taskFailure.message}\n\n`);
            streamer.artifact('SUMMARY', `Wrote failed ${String(planNumber).padStart(2, '0')}-SUMMARY.json`);
            throw new Error(`Implementation failed for ${taskFailure.issueId}: ${taskFailure.message}`);
        }
        const summary = createSummary(feature, planNumber, run.id, 'completed', taskResults);
        const writeResult = await deps.artifactManager.write(feature, 'SUMMARY', summary, planNumber);
        if (!writeResult.ok) {
            streamer.error(`Failed to write SUMMARY artifact: ${writeResult.errors?.join('; ')}`);
            failed = true;
            failureMessage = `Failed to write SUMMARY artifact: ${writeResult.errors?.join('; ')}`;
            return;
        }
        await deps.orchestratorService.logEvent({
            runId: run.id,
            sessionId: orchestratorSessionId,
            agentName: 'meridian-orchestrator',
            eventType: 'implement_completed',
            data: {
                feature,
                planNumber,
                taskCount: taskResults.length,
                agentRuns: taskRuns,
            },
        });
        streamer.heading(`Implementing: ${feature}`);
        streamer.markdown(`Executed ${taskResults.length} task(s) with meridian-implementer sessions. `
            + `All tasks reached done state.\n\n`);
        streamer.code('json', JSON.stringify({
            runId: run.id,
            tasks: taskResults,
            agentRuns: taskRuns,
        }, null, 2));
        streamer.artifact('SUMMARY', `Wrote ${String(planNumber).padStart(2, '0')}-SUMMARY.json`);
        streamer.progress('Implementation lifecycle completed');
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
                    eventType: 'implement_failed',
                    level: 'error',
                    data: {
                        error: failureMessage,
                    },
                });
            }
            catch {
                // Best-effort failure telemetry.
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
                            metadata: {
                                error: failureMessage,
                            },
                        });
                    }
                    await deps.orchestratorService.completeRun({
                        runId: run.id,
                        status: 'failed',
                        metadata: {
                            error: failureMessage,
                        },
                    });
                }
                else {
                    if (trackerSessionId)
                        deps.sessionTracker.completeSession(trackerSessionId);
                    if (orchestratorSessionId) {
                        await deps.orchestratorService.completeAgentSession({
                            sessionId: orchestratorSessionId,
                            state: 'done',
                            metadata: {
                                feature,
                                planNumber,
                            },
                        });
                    }
                    await deps.orchestratorService.completeRun({
                        runId: run.id,
                        status: 'completed',
                        metadata: {
                            feature,
                            planNumber,
                        },
                    });
                }
            }
            catch {
                // Never mask the primary command outcome with telemetry failures.
            }
        }
    }
}
//# sourceMappingURL=implementHandler.js.map
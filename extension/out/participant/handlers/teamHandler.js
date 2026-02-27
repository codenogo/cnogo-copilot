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
exports.handleTeam = handleTeam;
const vscode = __importStar(require("vscode"));
const arguments_js_1 = require("../utils/arguments.js");
const phase_js_1 = require("../utils/phase.js");
const memoryHelper_js_1 = require("../utils/memoryHelper.js");
const TEAM_USAGE = 'Usage: /team implement <feature-slug> [plan-number] | /team status [feature-slug] [run-id] [--run <run-id>]';
function parseTeamStatusArgs(parts, fallbackFeature) {
    const tokens = parts.slice(1);
    let feature;
    let runId;
    for (let i = 0; i < tokens.length; i += 1) {
        const token = tokens[i];
        if (!token)
            continue;
        if (token === '--run') {
            const next = tokens[i + 1];
            if (next) {
                runId = next;
                i += 1;
            }
            continue;
        }
        if (token.startsWith('--run=')) {
            runId = token.slice('--run='.length);
            continue;
        }
        if (token.startsWith('--')) {
            continue;
        }
        if (!feature) {
            feature = token;
            continue;
        }
        if (!runId) {
            runId = token;
        }
    }
    return {
        feature: feature ?? fallbackFeature ?? undefined,
        runId,
    };
}
function buildImplementerTaskPrompt(feature, planNumber, runId, taskIndex, task, worktreePath) {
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
        tdd: task.tdd,
        worktreePath,
        actor,
    };
    return [
        `Execute implementation task ${task.memoryId} for feature ${feature}.`,
        'Strict lifecycle requirements:',
        `1. Call memory_claim with { "id": "${task.memoryId}", "actor": "${actor}" }`,
        '2. Implement the task within listed files',
        '3. Run all verify commands',
        `4. Call memory_report_done with { "id": "${task.memoryId}", "actor": "${actor}" }`,
        '',
        'Task payload (JSON):',
        JSON.stringify(payload, null, 2),
    ].join('\n');
}
function workerMailbox(issueId) {
    return `worker:${issueId}`;
}
function buildDependents(dependencies) {
    const dependents = Array.from({ length: dependencies.length }, () => []);
    for (const [taskIndex, deps] of dependencies.entries()) {
        for (const depIndex of deps) {
            dependents[depIndex].push(taskIndex);
        }
    }
    return dependents;
}
function findDependencyCycle(dependencies) {
    const state = new Array(dependencies.length).fill(0);
    const stack = [];
    const dfs = (node) => {
        state[node] = 1;
        stack.push(node);
        for (const dep of dependencies[node]) {
            if (state[dep] === 0) {
                const cycle = dfs(dep);
                if (cycle)
                    return cycle;
                continue;
            }
            if (state[dep] === 1) {
                const start = stack.lastIndexOf(dep);
                if (start >= 0) {
                    return [...stack.slice(start), dep];
                }
            }
        }
        stack.pop();
        state[node] = 2;
        return null;
    };
    for (let i = 0; i < dependencies.length; i += 1) {
        if (state[i] !== 0)
            continue;
        const cycle = dfs(i);
        if (cycle)
            return cycle;
    }
    return null;
}
async function handleTeam(deps, args, streamer, _context, token) {
    const parts = args.trim().split(/\s+/).filter(Boolean);
    const subcommand = parts[0];
    if (!subcommand) {
        streamer.error(TEAM_USAGE);
        return;
    }
    if (subcommand === 'status') {
        await handleTeamStatus(deps, parts, streamer);
        return;
    }
    if (subcommand === 'implement') {
        await handleTeamImplement(deps, parts, streamer, token);
        return;
    }
    streamer.error(TEAM_USAGE);
}
async function handleTeamStatus(deps, parts, streamer) {
    const parsed = parseTeamStatusArgs(parts, deps.stateMachine.getFeature() ?? undefined);
    const feature = parsed.feature?.trim() ?? '';
    const runId = parsed.runId?.trim() ?? '';
    if (feature && !(0, arguments_js_1.isValidFeatureSlug)(feature)) {
        streamer.error('Invalid feature slug. Use only letters, numbers, ".", "_" or "-".');
        return;
    }
    let run = null;
    try {
        if (runId) {
            run = await deps.orchestratorService.getRun(runId);
        }
        else {
            run = await deps.orchestratorService.getActiveRun(feature || undefined, 'team');
            if (!run) {
                const recentRuns = await deps.orchestratorService.listRuns({
                    feature: feature || undefined,
                    mode: 'team',
                    limit: 1,
                });
                run = recentRuns[0] ?? null;
            }
        }
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        streamer.error(`Failed to load team run: ${message}`);
        return;
    }
    if (!run) {
        streamer.error(feature
            ? `No team orchestration runs found for feature \`${feature}\`.`
            : 'No team orchestration runs found.');
        return;
    }
    const snapshot = await deps.orchestratorService.getRunSnapshot(run.id);
    let sessionStatus = null;
    let messages = [];
    try {
        sessionStatus = await (0, memoryHelper_js_1.memory)(deps, 'session-status', { runId: run.id });
    }
    catch {
        // Run snapshot can exist even if worktree session state does not.
    }
    try {
        messages = await deps.orchestratorService.listAgentMessages({
            runId: run.id,
            limit: 40,
        });
    }
    catch {
        // Message ledger can be absent for older runs.
    }
    const stateSummary = snapshot.sessions.reduce((acc, session) => {
        acc[session.state] = (acc[session.state] ?? 0) + 1;
        return acc;
    }, {});
    const messageSummary = messages.reduce((acc, message) => {
        acc[message.status] = (acc[message.status] ?? 0) + 1;
        return acc;
    }, {});
    streamer.heading(`Team Status: ${snapshot.run.feature || feature || run.id}`);
    streamer.markdown(`Run ID: \`${snapshot.run.id}\`\n`);
    streamer.markdown(`Mode: \`${snapshot.run.mode}\` | Status: \`${snapshot.run.status}\`\n`);
    streamer.markdown(`Started: ${snapshot.run.startedAt}\n`);
    if (snapshot.run.completedAt) {
        streamer.markdown(`Completed: ${snapshot.run.completedAt}\n`);
    }
    streamer.markdown('\n');
    if (snapshot.sessions.length > 0) {
        streamer.table(['Session', 'Agent', 'State', 'Turns', 'Task'], snapshot.sessions.slice(0, 20).map((session) => [
            `\`${session.id}\``,
            session.agentName || '-',
            session.state,
            String(session.turns),
            session.taskId || '-',
        ]));
    }
    else {
        streamer.markdown('No agent sessions recorded for this run.\n\n');
    }
    if (snapshot.events.length > 0) {
        streamer.table(['Event', 'Agent', 'Level', 'Created'], snapshot.events.slice(0, 20).map((event) => [
            event.eventType,
            event.agentName || '-',
            event.level,
            event.createdAt,
        ]));
    }
    else {
        streamer.markdown('No orchestrator events recorded for this run.\n\n');
    }
    if (messages.length > 0) {
        streamer.table(['Message', 'From', 'To', 'Status', 'Created'], messages.slice(0, 20).map((message) => [
            message.subject || message.id,
            message.fromAgent,
            message.toAgent,
            message.status,
            message.createdAt,
        ]));
    }
    else {
        streamer.markdown('No agent messages recorded for this run.\n\n');
    }
    streamer.code('json', JSON.stringify({
        run: snapshot.run,
        sessionSummary: stateSummary,
        sessionCount: snapshot.sessions.length,
        eventCount: snapshot.events.length,
        messageSummary,
        messageCount: messages.length,
        sessions: snapshot.sessions,
        events: snapshot.events,
        messages,
        worktreeSession: sessionStatus,
    }, null, 2));
    streamer.progress('Team status loaded');
}
async function handleTeamImplement(deps, parts, streamer, token) {
    const feature = parts[1] || deps.stateMachine.getFeature();
    const planNumber = (0, arguments_js_1.parsePlanNumber)(parts[2]);
    if (!feature) {
        streamer.error(TEAM_USAGE);
        return;
    }
    if (!(0, arguments_js_1.isValidFeatureSlug)(feature)) {
        streamer.error('Invalid feature slug. Use only letters, numbers, ".", "_" or "-".');
        return;
    }
    if (planNumber === null) {
        streamer.error('Invalid plan number. Use an integer between 1 and 99.');
        return;
    }
    const plan = await deps.artifactManager.read(feature, 'PLAN', planNumber);
    if (!plan) {
        streamer.error(`Missing PLAN artifact for ${feature}.`);
        return;
    }
    if (!await (0, phase_js_1.transitionPhase)(deps, 'implement', feature, streamer))
        return;
    const runId = `team-${Date.now().toString(36)}`;
    const workspaceRoot = (0, phase_js_1.getWorkspaceRoot)();
    const configuredParallelismRaw = vscode.workspace.getConfiguration('cnogo').get('agentTeams.maxParallelWorkers', 3);
    const configuredParallelism = Number.isFinite(configuredParallelismRaw) ? configuredParallelismRaw : 3;
    const maxParallelWorkers = Math.max(1, Math.min(8, Math.floor(configuredParallelism)));
    let run = null;
    let trackerSessionId = null;
    let orchestratorSessionId = null;
    let tasks = [];
    let executablePlanTasks = [];
    const skippedClosedTasks = [];
    const taskSessionIds = new Map();
    const taskAssignmentMessageIds = new Map();
    const completedTaskSessions = new Set();
    let dependencySets = [];
    let dependencyEdgeCount = 0;
    let dependencyDescriptor = [];
    const agentRuns = [];
    const taskFailures = [];
    let setup;
    let merge;
    let status;
    let failed = false;
    let failureMessage = '';
    try {
        run = await deps.orchestratorService.ensureRun({
            runId,
            feature,
            mode: 'team',
            command: 'team implement',
            metadata: {
                planNumber,
                taskCount: plan.tasks.length,
                maxParallelWorkers,
            },
        });
        const activeRun = run;
        trackerSessionId = deps.sessionTracker.startSession('meridian-orchestrator', null, activeRun.id);
        const orchestratorSession = await deps.orchestratorService.startAgentSession({
            runId: activeRun.id,
            agentName: 'meridian-orchestrator',
            capability: 'team',
            taskId: `${feature}:${String(planNumber).padStart(2, '0')}`,
            state: 'working',
            metadata: {
                feature,
                planNumber,
            },
        });
        orchestratorSessionId = orchestratorSession.id;
        await deps.orchestratorService.logEvent({
            runId: activeRun.id,
            sessionId: orchestratorSession.id,
            agentName: 'meridian-orchestrator',
            eventType: 'team_implement_started',
            data: {
                feature,
                planNumber,
                taskCount: plan.tasks.length,
            },
        });
        const taskCandidates = plan.tasks.map((task, index) => ({
            task,
            index,
            issueId: task.memoryId,
            branch: `team/${feature}/${task.memoryId}`,
            worktreePath: `${workspaceRoot}/.cnogo/worktrees/${activeRun.id}/${task.memoryId}`,
            mergeOrder: index,
        }));
        const memoryViews = await Promise.all(taskCandidates.map(async (candidate) => ({
            candidate,
            issue: await (0, memoryHelper_js_1.memory)(deps, 'show', { id: candidate.issueId }),
        })));
        const executableEntries = memoryViews.filter(({ candidate, issue }) => {
            const status = typeof issue.status === 'string' ? issue.status : '';
            const state = typeof issue.state === 'string' ? issue.state : '';
            const isClosed = status === 'closed' || state === 'closed';
            if (isClosed) {
                skippedClosedTasks.push({
                    issueId: candidate.issueId,
                    status: status || 'closed',
                    state: state || 'closed',
                });
            }
            return !isClosed;
        });
        tasks = executableEntries.map(({ candidate }, index) => ({
            issueId: candidate.issueId,
            branch: candidate.branch,
            worktreePath: candidate.worktreePath,
            mergeOrder: index,
        }));
        executablePlanTasks = executableEntries.map(({ candidate }) => candidate.task);
        for (let i = 0; i < tasks.length; i += 1) {
            agentRuns.push(null);
        }
        await deps.orchestratorService.logEvent({
            runId: activeRun.id,
            sessionId: orchestratorSessionId ?? undefined,
            agentName: 'meridian-orchestrator',
            eventType: 'team_task_filter_applied',
            data: {
                planTaskCount: plan.tasks.length,
                runnableTaskCount: tasks.length,
                skippedClosedTasks,
            },
        });
        if (tasks.length === 0) {
            setup = {
                ok: true,
                runId: activeRun.id,
                note: 'All plan tasks are already closed in memory state.',
            };
            merge = {
                ok: true,
                runId: activeRun.id,
                merged: 0,
                status: 'skipped',
            };
            status = {
                runId: activeRun.id,
                skippedClosedTasks,
            };
            await deps.orchestratorService.logEvent({
                runId: activeRun.id,
                sessionId: orchestratorSessionId ?? undefined,
                agentName: 'meridian-orchestrator',
                eventType: 'team_implement_noop_all_closed',
                data: {
                    feature,
                    planNumber,
                    skippedClosedTasks,
                },
            });
            streamer.heading(`Team Implementation: ${feature}`);
            streamer.markdown(`Run ID: \`${activeRun.id}\`\n\n`);
            streamer.markdown('All tasks in this plan are already closed. No worker sessions were scheduled.\n\n');
            streamer.code('json', JSON.stringify({ setup, merge, status }, null, 2));
            streamer.progress('Team session orchestration executed');
            return;
        }
        dependencySets = tasks.map(() => new Set());
        const taskIndexByIssueId = new Map(tasks.map((task, index) => [task.issueId, index]));
        for (const [taskIndex, memoryView] of executableEntries.entries()) {
            for (const dep of memoryView.issue.deps ?? []) {
                if (dep.depType !== 'blocks' || !dep.dependsOnId)
                    continue;
                const depIndex = taskIndexByIssueId.get(dep.dependsOnId);
                if (depIndex === undefined || depIndex === taskIndex)
                    continue;
                dependencySets[taskIndex].add(depIndex);
            }
        }
        const cycle = findDependencyCycle(dependencySets);
        if (cycle) {
            const path = cycle
                .map((index) => tasks[index]?.issueId ?? `task-${index + 1}`)
                .join(' -> ');
            throw new Error(`Plan dependency cycle detected: ${path}`);
        }
        dependencyEdgeCount = dependencySets.reduce((sum, depsByTask) => sum + depsByTask.size, 0);
        dependencyDescriptor = tasks.map((task, index) => ({
            issueId: task.issueId,
            dependsOn: [...dependencySets[index]].map((depIndex) => tasks[depIndex].issueId),
        }));
        setup = await (0, memoryHelper_js_1.memory)(deps, 'session-setup', {
            runId: activeRun.id,
            feature,
            baseBranch: 'HEAD',
            targetBranch: 'HEAD',
            tasks,
        });
        for (const [taskIndex, task] of tasks.entries()) {
            const workerSession = await deps.orchestratorService.startAgentSession({
                runId: activeRun.id,
                agentName: 'meridian-implementer',
                capability: 'implement',
                taskId: task.issueId,
                parentAgent: 'meridian-orchestrator',
                state: 'queued',
                metadata: {
                    branch: task.branch,
                    worktreePath: task.worktreePath,
                },
            });
            taskSessionIds.set(task.issueId, workerSession.id);
            const assignmentMessage = await deps.orchestratorService.sendAgentMessage({
                runId: activeRun.id,
                fromAgent: 'meridian-orchestrator',
                toAgent: workerMailbox(task.issueId),
                subject: 'task-assignment',
                body: JSON.stringify({
                    issueId: task.issueId,
                    branch: task.branch,
                    worktreePath: task.worktreePath,
                    dependencies: [...dependencySets[taskIndex]].map((depIndex) => tasks[depIndex].issueId),
                }),
                status: 'queued',
                metadata: {
                    issueId: task.issueId,
                    sessionId: workerSession.id,
                },
            });
            taskAssignmentMessageIds.set(task.issueId, assignmentMessage.id);
        }
        await deps.orchestratorService.logEvent({
            runId: activeRun.id,
            sessionId: orchestratorSessionId ?? undefined,
            agentName: 'meridian-orchestrator',
            eventType: 'team_sessions_bootstrapped',
            data: {
                tasks: tasks.length,
                maxParallelWorkers,
                dependencyEdges: dependencyEdgeCount,
                dependencies: dependencyDescriptor,
            },
        });
        const dependents = buildDependents(dependencySets);
        const pendingTaskIndexes = new Set(tasks.map((_, index) => index));
        const executionStates = Array(tasks.length).fill('queued');
        const readyQueue = [];
        for (let i = 0; i < tasks.length; i += 1) {
            if (dependencySets[i].size === 0) {
                readyQueue.push(i);
            }
        }
        let stopScheduling = false;
        let activeWorkers = 0;
        const executeTask = async (index) => {
            const task = tasks[index];
            const taskSpec = executablePlanTasks[index];
            if (!task || !taskSpec) {
                const issueId = task?.issueId ?? `task-${index + 1}`;
                const message = `Missing plan task for memory issue ${issueId}`;
                taskFailures.push({ issueId, error: message });
                throw new Error(message);
            }
            const workerSessionId = taskSessionIds.get(task.issueId) ?? '';
            const assignmentMessageId = taskAssignmentMessageIds.get(task.issueId);
            if (assignmentMessageId) {
                try {
                    await deps.orchestratorService.markAgentMessageRead(assignmentMessageId);
                }
                catch {
                    // Best-effort message acknowledgement for worker assignment.
                }
            }
            await deps.orchestratorService.logEvent({
                runId: activeRun.id,
                sessionId: workerSessionId,
                agentName: 'meridian-implementer',
                eventType: 'team_task_execution_started',
                data: {
                    issueId: task.issueId,
                    index,
                    dependencies: [...dependencySets[index]].map((depIndex) => tasks[depIndex].issueId),
                },
            });
            try {
                const prompt = buildImplementerTaskPrompt(feature, planNumber, activeRun.id, index, taskSpec, task.worktreePath);
                const runResult = await deps.agentRunner.run({
                    agentName: 'meridian-implementer',
                    task: prompt,
                    context: {
                        feature,
                        planNumber,
                        runId: activeRun.id,
                        taskId: task.issueId,
                        worktreePath: task.worktreePath,
                    },
                    strictToolAvailability: true,
                }, token);
                if (!runResult.ok) {
                    throw new Error(runResult.error ?? `implementer failed for ${task.issueId}`);
                }
                if (workerSessionId) {
                    await deps.orchestratorService.completeAgentSession({
                        sessionId: workerSessionId,
                        state: 'done',
                        metadata: {
                            issueId: task.issueId,
                            turns: runResult.turns,
                            toolCalls: runResult.toolCalls,
                            invokedTools: runResult.invokedTools,
                        },
                    });
                    completedTaskSessions.add(workerSessionId);
                }
                await deps.orchestratorService.logEvent({
                    runId: activeRun.id,
                    sessionId: workerSessionId,
                    agentName: 'meridian-implementer',
                    eventType: 'team_task_execution_completed',
                    data: {
                        issueId: task.issueId,
                        turns: runResult.turns,
                        toolCalls: runResult.toolCalls,
                        missingTools: runResult.missingTools,
                    },
                });
                await deps.orchestratorService.sendAgentMessage({
                    runId: activeRun.id,
                    fromAgent: workerMailbox(task.issueId),
                    toAgent: 'meridian-orchestrator',
                    subject: 'task-completed',
                    body: JSON.stringify({
                        issueId: task.issueId,
                        turns: runResult.turns,
                        toolCalls: runResult.toolCalls,
                        missingTools: runResult.missingTools,
                    }),
                    status: 'delivered',
                    metadata: {
                        issueId: task.issueId,
                        sessionId: workerSessionId,
                    },
                });
                agentRuns[index] = {
                    issueId: task.issueId,
                    model: `${runResult.model.vendor}/${runResult.model.family}`,
                    turns: runResult.turns,
                    toolCalls: runResult.toolCalls,
                    output: runResult.text.length > 300 ? `${runResult.text.slice(0, 300)}...` : runResult.text,
                };
            }
            catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                taskFailures.push({ issueId: task.issueId, error: message });
                if (workerSessionId && !completedTaskSessions.has(workerSessionId)) {
                    try {
                        await deps.orchestratorService.completeAgentSession({
                            sessionId: workerSessionId,
                            state: 'failed',
                            metadata: {
                                issueId: task.issueId,
                                error: message,
                            },
                        });
                        completedTaskSessions.add(workerSessionId);
                    }
                    catch {
                        // Best-effort failure status for child sessions.
                    }
                }
                try {
                    await deps.orchestratorService.logEvent({
                        runId: activeRun.id,
                        sessionId: workerSessionId,
                        agentName: 'meridian-implementer',
                        eventType: 'team_task_execution_failed',
                        level: 'error',
                        data: {
                            issueId: task.issueId,
                            error: message,
                        },
                    });
                }
                catch {
                    // Best-effort task-level telemetry.
                }
                try {
                    await deps.orchestratorService.sendAgentMessage({
                        runId: activeRun.id,
                        fromAgent: workerMailbox(task.issueId),
                        toAgent: 'meridian-orchestrator',
                        subject: 'task-failed',
                        body: JSON.stringify({
                            issueId: task.issueId,
                            error: message,
                        }),
                        status: 'delivered',
                        metadata: {
                            issueId: task.issueId,
                            sessionId: workerSessionId,
                            level: 'error',
                        },
                    });
                }
                catch {
                    // Best-effort message for worker failure.
                }
                throw error instanceof Error ? error : new Error(message);
            }
        };
        await new Promise((resolve) => {
            const pump = () => {
                while (!stopScheduling && activeWorkers < maxParallelWorkers && readyQueue.length > 0) {
                    const nextIndex = readyQueue.shift();
                    if (!pendingTaskIndexes.has(nextIndex))
                        continue;
                    pendingTaskIndexes.delete(nextIndex);
                    executionStates[nextIndex] = 'running';
                    activeWorkers += 1;
                    void executeTask(nextIndex)
                        .then(() => {
                        executionStates[nextIndex] = 'done';
                        for (const dependentIndex of dependents[nextIndex]) {
                            if (!pendingTaskIndexes.has(dependentIndex))
                                continue;
                            const unresolved = [...dependencySets[dependentIndex]].some((depIndex) => executionStates[depIndex] !== 'done');
                            if (!unresolved && !readyQueue.includes(dependentIndex)) {
                                readyQueue.push(dependentIndex);
                            }
                        }
                    })
                        .catch(() => {
                        executionStates[nextIndex] = 'failed';
                        stopScheduling = true;
                    })
                        .finally(() => {
                        activeWorkers -= 1;
                        if (!stopScheduling) {
                            pump();
                        }
                        if (activeWorkers === 0 && (stopScheduling || readyQueue.length === 0)) {
                            resolve();
                        }
                    });
                }
                if (activeWorkers === 0 && (stopScheduling || readyQueue.length === 0)) {
                    resolve();
                }
            };
            pump();
        });
        if (stopScheduling && pendingTaskIndexes.size > 0) {
            for (const pendingIndex of pendingTaskIndexes) {
                executionStates[pendingIndex] = 'skipped';
                const pendingTask = tasks[pendingIndex];
                const workerSessionId = taskSessionIds.get(pendingTask.issueId) ?? '';
                const unresolvedDependencies = [...dependencySets[pendingIndex]]
                    .filter((depIndex) => executionStates[depIndex] !== 'done')
                    .map((depIndex) => tasks[depIndex].issueId);
                if (workerSessionId && !completedTaskSessions.has(workerSessionId)) {
                    try {
                        await deps.orchestratorService.completeAgentSession({
                            sessionId: workerSessionId,
                            state: 'cancelled',
                            metadata: {
                                issueId: pendingTask.issueId,
                                reason: 'dependency_not_satisfied',
                                unresolvedDependencies,
                            },
                        });
                        completedTaskSessions.add(workerSessionId);
                    }
                    catch {
                        // Best-effort cancellation status for skipped child sessions.
                    }
                }
                try {
                    await deps.orchestratorService.logEvent({
                        runId: activeRun.id,
                        sessionId: workerSessionId,
                        agentName: 'meridian-implementer',
                        eventType: 'team_task_execution_skipped',
                        level: 'warn',
                        data: {
                            issueId: pendingTask.issueId,
                            reason: 'dependency_not_satisfied',
                            unresolvedDependencies,
                        },
                    });
                }
                catch {
                    // Best-effort skip telemetry.
                }
                try {
                    await deps.orchestratorService.sendAgentMessage({
                        runId: activeRun.id,
                        fromAgent: workerMailbox(pendingTask.issueId),
                        toAgent: 'meridian-orchestrator',
                        subject: 'task-skipped',
                        body: JSON.stringify({
                            issueId: pendingTask.issueId,
                            reason: 'dependency_not_satisfied',
                            unresolvedDependencies,
                        }),
                        status: 'delivered',
                        metadata: {
                            issueId: pendingTask.issueId,
                            sessionId: workerSessionId,
                            reason: 'dependency_not_satisfied',
                        },
                    });
                }
                catch {
                    // Best-effort message for dependency skip.
                }
            }
        }
        if (!stopScheduling && pendingTaskIndexes.size > 0) {
            const stalledIssues = [...pendingTaskIndexes].map((index) => tasks[index].issueId);
            throw new Error(`Dependency scheduler stalled with pending tasks: ${stalledIssues.join(', ')}`);
        }
        if (taskFailures.length > 0) {
            await deps.orchestratorService.logEvent({
                runId: activeRun.id,
                sessionId: orchestratorSessionId ?? undefined,
                agentName: 'meridian-orchestrator',
                eventType: 'team_task_batch_failed',
                level: 'error',
                data: {
                    failures: taskFailures,
                },
            });
            const failureSummary = taskFailures.map((failure) => `${failure.issueId}: ${failure.error}`).join('; ');
            throw new Error(`Worker task failures: ${failureSummary}`);
        }
        merge = await (0, memoryHelper_js_1.memory)(deps, 'session-merge', { runId: activeRun.id });
        status = await (0, memoryHelper_js_1.memory)(deps, 'session-status', { runId: activeRun.id });
        streamer.heading(`Team Implementation: ${feature}`);
        streamer.markdown(`Run ID: \`${activeRun.id}\`\n\n`);
        streamer.code('json', JSON.stringify({
            setup,
            parallelism: maxParallelWorkers,
            skippedClosedTasks,
            agentRuns: agentRuns.filter((runEntry) => runEntry !== null),
            merge,
            status,
        }, null, 2));
        streamer.progress('Team session orchestration executed');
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
                    eventType: 'team_implement_failed',
                    level: 'error',
                    data: {
                        error: failureMessage,
                    },
                });
            }
            catch {
                // Best-effort telemetry.
            }
            for (const [issueId, sessionId] of taskSessionIds.entries()) {
                if (completedTaskSessions.has(sessionId))
                    continue;
                try {
                    await deps.orchestratorService.completeAgentSession({
                        sessionId,
                        state: 'failed',
                        metadata: {
                            issueId,
                            error: failureMessage,
                        },
                    });
                }
                catch {
                    // Best-effort cleanup for child sessions.
                }
            }
        }
        throw error;
    }
    finally {
        try {
            if (!run) {
                // Run creation failed before orchestration state could be persisted.
            }
            else if (failed) {
                if (trackerSessionId) {
                    deps.sessionTracker.markStalled(trackerSessionId);
                }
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
                if (trackerSessionId) {
                    deps.sessionTracker.completeSession(trackerSessionId);
                }
                await deps.orchestratorService.logEvent({
                    runId: run.id,
                    sessionId: orchestratorSessionId ?? '',
                    agentName: 'meridian-orchestrator',
                    eventType: 'team_implement_completed',
                    data: {
                        feature,
                        planNumber,
                    },
                });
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
//# sourceMappingURL=teamHandler.js.map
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
exports.handleQuick = handleQuick;
exports.handleSpawn = handleSpawn;
exports.handleStatus = handleStatus;
exports.handleGraph = handleGraph;
exports.handleResume = handleResume;
exports.handleSync = handleSync;
exports.handleDebug = handleDebug;
exports.handleInit = handleInit;
const vscode = __importStar(require("vscode"));
const phase_js_1 = require("../utils/phase.js");
const memoryHelper_js_1 = require("../utils/memoryHelper.js");
const arguments_js_1 = require("../utils/arguments.js");
const planUtils_js_1 = require("../utils/planUtils.js");
function escapeMermaidLabel(value) {
    return value
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\r?\n/g, '\\n');
}
function summarizeRunSnapshot(snapshot) {
    const sessionStates = snapshot.sessions.reduce((acc, session) => {
        acc[session.state] = (acc[session.state] ?? 0) + 1;
        return acc;
    }, {});
    const eventLevels = snapshot.events.reduce((acc, event) => {
        acc[event.level] = (acc[event.level] ?? 0) + 1;
        return acc;
    }, {});
    return {
        sessionCount: snapshot.sessions.length,
        eventCount: snapshot.events.length,
        sessionStates,
        eventLevels,
        latestEvents: snapshot.events.slice(0, 5).map((event) => ({
            eventType: event.eventType,
            level: event.level,
            agentName: event.agentName,
            createdAt: event.createdAt,
        })),
    };
}
async function resolveOrchestratorSnapshot(deps, feature) {
    const activeTeam = await deps.orchestratorService.getActiveRun(feature, 'team');
    const activeSolo = activeTeam ? null : await deps.orchestratorService.getActiveRun(feature, 'solo');
    const run = activeTeam ?? activeSolo;
    if (!run)
        return null;
    try {
        const snapshot = await deps.orchestratorService.getRunSnapshot(run.id);
        return {
            snapshot,
            summary: summarizeRunSnapshot(snapshot),
        };
    }
    catch {
        return null;
    }
}
async function handleQuick(deps, args, streamer, _context, _token) {
    const title = args.trim();
    if (!title) {
        streamer.error('Usage: /quick <task description>');
        return;
    }
    const feature = `quick-${Date.now().toString(36)}`;
    if (!await (0, phase_js_1.transitionPhase)(deps, 'implement', feature, streamer))
        return;
    const issue = await (0, memoryHelper_js_1.memory)(deps, 'create', {
        title,
        type: 'quick',
        feature,
        phase: 'implement',
        labels: ['quick'],
    });
    await (0, memoryHelper_js_1.memory)(deps, 'claim', { id: issue.id, actor: 'implementer' });
    await (0, memoryHelper_js_1.memory)(deps, 'report-done', { id: issue.id, actor: 'implementer' });
    await (0, memoryHelper_js_1.memory)(deps, 'close', { id: issue.id, reason: 'completed', actor: 'leader' });
    streamer.heading('Quick Task Executed');
    streamer.markdown(`Created and completed quick issue \`${issue.id}\`.\n\n`);
    streamer.progress('Quick lifecycle complete');
}
async function handleSpawn(deps, args, streamer, _context, token) {
    const parts = args.trim().split(/\s+/).filter(Boolean);
    const specialization = parts[0];
    const task = parts.slice(1).join(' ');
    if (!specialization || !task) {
        streamer.error('Usage: /spawn <specialization> <task description>');
        return;
    }
    const selected = deps.handoffManager.selectAgent(specialization === 'debug' ? 'debug'
        : specialization === 'review' ? 'review'
            : specialization === 'plan' ? 'plan'
                : specialization === 'resolve' ? 'resolve'
                    : 'implement');
    const feature = deps.stateMachine.getFeature() ?? '';
    const run = await deps.orchestratorService.ensureRun({
        feature,
        mode: 'team',
        command: 'spawn',
        metadata: { specialization },
    });
    const handoffId = deps.handoffManager.recordHandoff('meridian-orchestrator', selected, task, { specialization });
    const trackerSessionId = deps.sessionTracker.startSession(selected, handoffId, run.id);
    const agentSession = await deps.orchestratorService.startAgentSession({
        runId: run.id,
        agentName: selected,
        capability: specialization,
        taskId: handoffId,
        parentAgent: 'meridian-orchestrator',
        state: 'queued',
        metadata: { task, specialization },
    });
    await deps.orchestratorService.logEvent({
        runId: run.id,
        sessionId: agentSession.id,
        agentName: selected,
        eventType: 'spawn_requested',
        level: 'info',
        data: {
            handoffId,
            specialization,
            task,
        },
    });
    let result;
    try {
        result = await deps.agentRunner.run({
            agentName: selected,
            task,
            context: {
                feature,
                runId: run.id,
                handoffId,
                specialization,
            },
            strictToolAvailability: true,
        }, token);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        deps.sessionTracker.markStalled(trackerSessionId);
        await deps.orchestratorService.completeAgentSession({
            sessionId: agentSession.id,
            state: 'failed',
            metadata: {
                error: message,
            },
        });
        await deps.orchestratorService.logEvent({
            runId: run.id,
            sessionId: agentSession.id,
            agentName: selected,
            eventType: 'spawn_failed',
            level: 'error',
            data: {
                handoffId,
                specialization,
                error: message,
            },
        });
        streamer.error(`Spawned agent failed: ${message}`);
        return;
    }
    if (!result.ok) {
        deps.sessionTracker.markStalled(trackerSessionId);
        await deps.orchestratorService.completeAgentSession({
            sessionId: agentSession.id,
            state: 'failed',
            metadata: {
                error: result.error,
                turns: result.turns,
                toolCalls: result.toolCalls,
            },
        });
        await deps.orchestratorService.logEvent({
            runId: run.id,
            sessionId: agentSession.id,
            agentName: selected,
            eventType: 'spawn_failed',
            level: 'error',
            data: {
                handoffId,
                specialization,
                error: result.error ?? 'agent execution failed',
            },
        });
        streamer.error(`Spawned agent failed: ${result.error ?? 'unknown error'}`);
        return;
    }
    deps.handoffManager.completeHandoff(handoffId, {
        model: result.model,
        turns: result.turns,
        toolCalls: result.toolCalls,
    });
    deps.sessionTracker.completeSession(trackerSessionId);
    await deps.orchestratorService.completeAgentSession({
        sessionId: agentSession.id,
        state: 'done',
        metadata: {
            model: result.model,
            turns: result.turns,
            toolCalls: result.toolCalls,
            invokedTools: result.invokedTools,
        },
    });
    await deps.orchestratorService.logEvent({
        runId: run.id,
        sessionId: agentSession.id,
        agentName: selected,
        eventType: 'spawn_completed',
        data: {
            handoffId,
            specialization,
            turns: result.turns,
            toolCalls: result.toolCalls,
        },
    });
    streamer.heading(`Spawned: ${selected}`);
    streamer.markdown(`Run: \`${run.id}\`\n`);
    streamer.markdown(`Recorded handoff \`${handoffId}\` for task: ${task}\n`);
    streamer.markdown(`Agent session: \`${agentSession.id}\`\n`);
    streamer.markdown(`Model: \`${result.model.vendor}/${result.model.family}\`\n`);
    streamer.markdown(`Turns: ${result.turns} | Tool calls: ${result.toolCalls}\n\n`);
    if (result.text.trim()) {
        const excerpt = result.text.length > 4000 ? `${result.text.slice(0, 4000)}\n...[truncated]` : result.text;
        streamer.markdown('### Agent Output\n\n');
        streamer.markdown(`${excerpt}\n\n`);
    }
    streamer.progress('Specialist handoff executed');
}
async function handleStatus(deps, _args, streamer, _context, _token) {
    const phase = deps.stateMachine.getPhase();
    const feature = deps.stateMachine.getFeature();
    const orchestrator = await resolveOrchestratorSnapshot(deps, feature ?? undefined);
    const stats = await (0, memoryHelper_js_1.memory)(deps, 'stats', feature ? { feature } : {});
    const prime = await (0, memoryHelper_js_1.memory)(deps, 'prime', feature ? { feature, limit: 5 } : { limit: 5 }, false);
    streamer.heading('Workflow Status');
    streamer.markdown(`**Phase:** ${phase}\n`);
    streamer.markdown(`**Feature:** ${feature ?? 'none'}\n\n`);
    if (orchestrator) {
        const { snapshot, summary } = orchestrator;
        streamer.markdown(`**Active run:** \`${snapshot.run.id}\` (${snapshot.run.mode}, ${snapshot.run.status})\n`);
        streamer.markdown(`**Sessions:** ${summary.sessionCount} | **Events:** ${summary.eventCount}\n\n`);
        streamer.code('json', JSON.stringify({
            run: snapshot.run,
            summary,
        }, null, 2));
    }
    streamer.code('json', JSON.stringify(stats, null, 2));
    streamer.markdown('\n');
    streamer.markdown(typeof prime === 'string' ? prime : JSON.stringify(prime, null, 2));
    const suggestion = deps.stateMachine.getSuggestedNextCommand();
    if (suggestion) {
        streamer.markdown(`\n**Suggested next:** \`${suggestion}\`\n`);
    }
}
async function handleGraph(deps, args, streamer, _context, _token) {
    const parts = args.trim().split(/\s+/).filter(Boolean);
    const currentFeature = deps.stateMachine.getFeature();
    let feature = currentFeature;
    let planToken;
    if (parts.length > 0) {
        if ((0, arguments_js_1.isValidFeatureSlug)(parts[0])) {
            feature = parts[0];
            planToken = parts[1];
        }
        else if (/^\d+$/.test(parts[0]) && currentFeature) {
            planToken = parts[0];
        }
        else {
            streamer.error('Usage: /graph <feature-slug> [plan-number]');
            return;
        }
    }
    if (!feature || !(0, arguments_js_1.isValidFeatureSlug)(feature)) {
        streamer.error('Usage: /graph <feature-slug> [plan-number]');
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
        const detected = await (0, planUtils_js_1.detectLatestPlanNumber)(deps.artifactManager, feature);
        if (detected === null) {
            streamer.error(`No PLAN artifacts found for feature \`${feature}\`.`);
            return;
        }
        planNumber = detected;
    }
    const plan = await deps.artifactManager.read(feature, 'PLAN', planNumber);
    if (!plan) {
        streamer.error(`Missing PLAN artifact for ${feature} plan ${String(planNumber).padStart(2, '0')}.`);
        return;
    }
    if (!plan.memoryPlanId) {
        streamer.error(`PLAN artifact ${String(planNumber).padStart(2, '0')} is missing memoryPlanId. Regenerate with /plan.`);
        return;
    }
    const issueViews = await Promise.all(plan.tasks.map(async (task) => {
        try {
            const issue = await (0, memoryHelper_js_1.memory)(deps, 'show', { id: task.memoryId });
            return {
                id: task.memoryId,
                status: issue.status ?? 'unknown',
                state: issue.state ?? 'unknown',
                deps: issue.deps ?? [],
                exists: true,
            };
        }
        catch {
            return {
                id: task.memoryId,
                status: 'missing',
                state: 'missing',
                deps: [],
                exists: false,
            };
        }
    }));
    const issueById = new Map(issueViews.map((entry) => [entry.id, entry]));
    const taskIds = new Set(plan.tasks.map((task) => task.memoryId));
    const taskIndexById = new Map(plan.tasks.map((task, index) => [task.memoryId, index]));
    const blockedEdges = [];
    const dependenciesByTask = Array.from({ length: plan.tasks.length }, () => new Set());
    for (const [taskIndex, task] of plan.tasks.entries()) {
        const issue = issueById.get(task.memoryId);
        for (const dep of issue?.deps ?? []) {
            if (dep.depType !== 'blocks' || !dep.dependsOnId)
                continue;
            const depIndex = taskIndexById.get(dep.dependsOnId);
            if (depIndex === undefined)
                continue;
            if (depIndex === taskIndex)
                continue;
            if (dependenciesByTask[taskIndex].has(depIndex + 1))
                continue;
            dependenciesByTask[taskIndex].add(depIndex + 1);
            blockedEdges.push({
                from: depIndex + 1,
                to: taskIndex + 1,
            });
        }
    }
    const cycles = await (0, memoryHelper_js_1.memory)(deps, 'cycles', { feature });
    const relevantCycles = cycles.filter((cycle) => cycle.some((id) => taskIds.has(id)));
    const mermaidLines = [
        'graph TD',
        `  PLAN["Plan ${String(planNumber).padStart(2, '0')}: ${escapeMermaidLabel(feature)}\\n${escapeMermaidLabel(plan.memoryPlanId)}"]`,
    ];
    for (const [index, task] of plan.tasks.entries()) {
        const nodeId = `T${index + 1}`;
        const issue = issueById.get(task.memoryId);
        const label = `${index + 1}. ${task.name}\\n${task.memoryId}\\n${issue?.state ?? 'unknown'}/${issue?.status ?? 'unknown'}`;
        mermaidLines.push(`  ${nodeId}["${escapeMermaidLabel(label)}"]`);
        mermaidLines.push(`  PLAN --> ${nodeId}`);
    }
    for (const edge of blockedEdges) {
        mermaidLines.push(`  T${edge.from} --> T${edge.to}`);
    }
    const rows = plan.tasks.map((task, index) => {
        const depsByIndex = [...dependenciesByTask[index]]
            .sort((a, b) => a - b)
            .map((depIndex) => `T${String(depIndex).padStart(2, '0')}`)
            .join(', ') || '-';
        const issue = issueById.get(task.memoryId);
        return [
            `T${String(index + 1).padStart(2, '0')}`,
            task.name.replace(/\|/g, '\\|'),
            `\`${task.memoryId}\``,
            depsByIndex,
            `${issue?.state ?? 'unknown'} / ${issue?.status ?? 'unknown'}`,
        ];
    });
    const missingIssues = issueViews.filter((entry) => !entry.exists).map((entry) => entry.id);
    streamer.heading(`Plan Graph: ${feature}`);
    streamer.markdown(`Plan ${String(planNumber).padStart(2, '0')} with ${plan.tasks.length} task(s).\n\n`);
    streamer.markdown(`Memory plan node: \`${plan.memoryPlanId}\`\n\n`);
    streamer.markdown('Dependency edges shown below are sourced from memory backend `blocks` relations.\n\n');
    streamer.table(['Node', 'Task', 'Issue', 'Depends On', 'State / Status'], rows);
    streamer.code('mermaid', mermaidLines.join('\n'));
    if (relevantCycles.length > 0) {
        streamer.markdown(`Detected ${relevantCycles.length} cycle(s) involving plan tasks:\n`);
        for (const cycle of relevantCycles) {
            streamer.markdown(`- ${cycle.join(' -> ')}\n`);
        }
        streamer.markdown('\n');
    }
    else {
        streamer.markdown('No cycles detected for this plan task set.\n\n');
    }
    if (missingIssues.length > 0) {
        streamer.markdown('Missing memory tasks:\n');
        for (const id of missingIssues) {
            streamer.markdown(`- \`${id}\`\n`);
        }
        streamer.markdown('\n');
    }
    streamer.progress('Plan dependency graph generated');
}
async function handleResume(deps, _args, streamer, _context, _token) {
    const featureHint = deps.stateMachine.getFeature() ?? undefined;
    const bootstrap = await (0, memoryHelper_js_1.memory)(deps, 'resume-bootstrap', featureHint ? { feature: featureHint, limit: 8 } : { limit: 8 });
    const feature = typeof bootstrap.feature === 'string' ? bootstrap.feature : '';
    const phase = typeof bootstrap.phase === 'string' ? bootstrap.phase : '';
    if (feature
        && (phase === 'discuss' || phase === 'plan' || phase === 'implement' || phase === 'verify' || phase === 'review' || phase === 'ship')) {
        deps.stateMachine.forceSet(phase, feature);
    }
    const orchestrator = await resolveOrchestratorSnapshot(deps, feature || undefined);
    const nextCommand = typeof bootstrap.nextCommand === 'string' && bootstrap.nextCommand.trim().length > 0
        ? bootstrap.nextCommand.trim()
        : null;
    streamer.heading('Workflow Resume');
    streamer.markdown('Recovered workflow state from memory backend checkpoints and reconciled active sessions.\n\n');
    if (feature) {
        streamer.markdown(`Feature: \`${feature}\`\n`);
    }
    if (phase) {
        streamer.markdown(`Phase: \`${phase}\`\n`);
    }
    if (nextCommand) {
        streamer.markdown(`Next command: \`${nextCommand}\`\n`);
    }
    streamer.markdown('\n');
    streamer.code('json', JSON.stringify({
        bootstrap,
        orchestrator: orchestrator ? {
            run: orchestrator.snapshot.run,
            summary: orchestrator.summary,
        } : null,
    }, null, 2));
    streamer.progress('Resume bootstrap loaded');
}
async function handleSync(deps, _args, streamer, _context, _token) {
    const synced = await (0, memoryHelper_js_1.memory)(deps, 'sync', {});
    streamer.heading('Memory Sync');
    streamer.markdown('Exported memory data and staged `.cnogo/issues.jsonl`.\n\n');
    streamer.code('json', JSON.stringify(synced, null, 2));
    streamer.progress('Sync completed');
}
async function handleDebug(deps, args, streamer, _context, _token) {
    const summary = args.trim();
    if (!summary) {
        streamer.error('Usage: /debug <error description or file:line>');
        return;
    }
    const feature = deps.stateMachine.getFeature() ?? `debug-${Date.now().toString(36)}`;
    const issue = await (0, memoryHelper_js_1.memory)(deps, 'create', {
        title: `Debug: ${summary}`,
        description: summary,
        type: 'bug',
        feature,
        phase: 'implement',
        labels: ['debug'],
    });
    streamer.heading('Debug Investigation');
    streamer.markdown(`Created bug issue \`${issue.id}\` for investigation.\n`);
    streamer.progress('Debugger task registered in memory');
}
async function handleInit(deps, _args, streamer, _context, _token) {
    const workspaceRoot = (0, phase_js_1.getWorkspaceRoot)();
    const init = await (0, memoryHelper_js_1.memory)(deps, 'init', {});
    const featureDir = vscode.Uri.file(`${workspaceRoot}/docs/planning/work/features`);
    const quickDir = vscode.Uri.file(`${workspaceRoot}/docs/planning/work/quick`);
    const researchDir = vscode.Uri.file(`${workspaceRoot}/docs/planning/work/research`);
    await vscode.workspace.fs.createDirectory(featureDir);
    await vscode.workspace.fs.createDirectory(quickDir);
    await vscode.workspace.fs.createDirectory(researchDir);
    streamer.heading('Workspace Initialization');
    streamer.markdown('Initialized memory backend and workflow directories.\n\n');
    streamer.code('json', JSON.stringify(init, null, 2));
    streamer.progress('Initialization complete');
}
//# sourceMappingURL=lifecycleHandlers.js.map
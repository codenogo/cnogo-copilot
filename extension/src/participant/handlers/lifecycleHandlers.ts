import * as vscode from 'vscode';
import type { ResponseStreamer } from '../responseStreamer.js';
import type { CommandHandlerDeps } from '../commandRouter.js';
import { transitionPhase, getWorkspaceRoot } from '../utils/phase.js';
import { memory } from '../utils/memoryHelper.js';
import type { OrchestratorRunSnapshot } from '../../orchestrator/orchestratorService.js';
import type { AgentRunResult } from '../../orchestrator/agentRunner.js';
import type { MemoryIssueView, PlanArtifact } from '../../types/index.js';
import { isValidFeatureSlug, parsePlanNumber } from '../utils/arguments.js';
import { detectLatestPlanNumber } from '../utils/planUtils.js';

interface RunSummary {
  sessionCount: number;
  eventCount: number;
  sessionStates: Record<string, number>;
  eventLevels: Record<string, number>;
  latestEvents: Array<{
    eventType: string;
    level: string;
    agentName: string;
    createdAt: string;
  }>;
}

interface MemoryCyclesResult extends Array<string[]> {}

interface ResumeBootstrapResult {
  runId?: string;
  feature?: string;
  phase?: string;
  nextCommand?: string;
  checkpoint?: unknown;
  recentCheckpoints?: unknown[];
  reconciled?: unknown;
  stats?: unknown;
  ready?: unknown;
  prime?: unknown;
}

function escapeMermaidLabel(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, '\\n');
}

function summarizeRunSnapshot(snapshot: OrchestratorRunSnapshot): RunSummary {
  const sessionStates = snapshot.sessions.reduce<Record<string, number>>((acc, session) => {
    acc[session.state] = (acc[session.state] ?? 0) + 1;
    return acc;
  }, {});

  const eventLevels = snapshot.events.reduce<Record<string, number>>((acc, event) => {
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

async function resolveOrchestratorSnapshot(
  deps: CommandHandlerDeps,
  feature?: string,
): Promise<{ snapshot: OrchestratorRunSnapshot; summary: RunSummary } | null> {
  const activeTeam = await deps.orchestratorService.getActiveRun(feature, 'team');
  const activeSolo = activeTeam ? null : await deps.orchestratorService.getActiveRun(feature, 'solo');
  const run = activeTeam ?? activeSolo;

  if (!run) return null;

  try {
    const snapshot = await deps.orchestratorService.getRunSnapshot(run.id);
    return {
      snapshot,
      summary: summarizeRunSnapshot(snapshot),
    };
  } catch {
    return null;
  }
}

export async function handleQuick(
  deps: CommandHandlerDeps,
  args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const title = args.trim();
  if (!title) {
    streamer.error('Usage: /quick <task description>');
    return;
  }

  const feature = `quick-${Date.now().toString(36)}`;
  if (!await transitionPhase(deps, 'implement', feature, streamer)) return;

  const issue = await memory(deps, 'create', {
    title,
    type: 'quick',
    feature,
    phase: 'implement',
    labels: ['quick'],
  }) as { id: string };

  await memory(deps, 'claim', { id: issue.id, actor: 'implementer' });
  await memory(deps, 'report-done', { id: issue.id, actor: 'implementer' });
  await memory(deps, 'close', { id: issue.id, reason: 'completed', actor: 'leader' });

  streamer.heading('Quick Task Executed');
  streamer.markdown(`Created and completed quick issue \`${issue.id}\`.\n\n`);
  streamer.progress('Quick lifecycle complete');
}

export async function handleSpawn(
  deps: CommandHandlerDeps,
  args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  token: vscode.CancellationToken,
): Promise<void> {
  const parts = args.trim().split(/\s+/).filter(Boolean);
  const specialization = parts[0];
  const task = parts.slice(1).join(' ');

  if (!specialization || !task) {
    streamer.error('Usage: /spawn <specialization> <task description>');
    return;
  }

  const selected = deps.handoffManager.selectAgent(
    specialization === 'debug' ? 'debug'
      : specialization === 'review' ? 'review'
        : specialization === 'plan' ? 'plan'
          : specialization === 'resolve' ? 'resolve'
            : 'implement'
  );
  const feature = deps.stateMachine.getFeature() ?? '';
  const run = await deps.orchestratorService.ensureRun({
    feature,
    mode: 'team',
    command: 'spawn',
    metadata: { specialization },
  });

  const handoffId = deps.handoffManager.recordHandoff(
    'meridian-orchestrator',
    selected,
    task,
    { specialization },
  );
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

  let result: AgentRunResult;
  try {
    result = await deps.agentRunner.run(
      {
        agentName: selected,
        task,
        context: {
          feature,
          runId: run.id,
          handoffId,
          specialization,
        },
        strictToolAvailability: true,
      },
      token,
    );
  } catch (error) {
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

export async function handleStatus(
  deps: CommandHandlerDeps,
  _args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const phase = deps.stateMachine.getPhase();
  const feature = deps.stateMachine.getFeature();
  const orchestrator = await resolveOrchestratorSnapshot(deps, feature ?? undefined);

  const stats = await memory(deps, 'stats', feature ? { feature } : {});
  const prime = await memory(deps, 'prime', feature ? { feature, limit: 5 } : { limit: 5 }, false);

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

export async function handleGraph(
  deps: CommandHandlerDeps,
  args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const parts = args.trim().split(/\s+/).filter(Boolean);
  const currentFeature = deps.stateMachine.getFeature();
  let feature = currentFeature;
  let planToken: string | undefined;

  if (parts.length > 0) {
    if (isValidFeatureSlug(parts[0])) {
      feature = parts[0];
      planToken = parts[1];
    } else if (/^\d+$/.test(parts[0]) && currentFeature) {
      planToken = parts[0];
    } else {
      streamer.error('Usage: /graph <feature-slug> [plan-number]');
      return;
    }
  }

  if (!feature || !isValidFeatureSlug(feature)) {
    streamer.error('Usage: /graph <feature-slug> [plan-number]');
    return;
  }

  let planNumber: number;
  if (planToken) {
    const parsed = parsePlanNumber(planToken);
    if (parsed === null) {
      streamer.error('Invalid plan number. Use an integer between 1 and 99.');
      return;
    }
    planNumber = parsed;
  } else {
    const detected = await detectLatestPlanNumber(deps.artifactManager, feature);
    if (detected === null) {
      streamer.error(`No PLAN artifacts found for feature \`${feature}\`.`);
      return;
    }
    planNumber = detected;
  }

  const plan = await deps.artifactManager.read<PlanArtifact>(feature, 'PLAN', planNumber);
  if (!plan) {
    streamer.error(`Missing PLAN artifact for ${feature} plan ${String(planNumber).padStart(2, '0')}.`);
    return;
  }
  if (!plan.memoryPlanId) {
    streamer.error(`PLAN artifact ${String(planNumber).padStart(2, '0')} is missing memoryPlanId. Regenerate with /plan.`);
    return;
  }

  const issueViews = await Promise.all(
    plan.tasks.map(async (task) => {
      try {
        const issue = await memory(deps, 'show', { id: task.memoryId }) as MemoryIssueView;
        return {
          id: task.memoryId,
          status: issue.status ?? 'unknown',
          state: issue.state ?? 'unknown',
          deps: issue.deps ?? [],
          exists: true,
        };
      } catch {
        return {
          id: task.memoryId,
          status: 'missing',
          state: 'missing',
          deps: [],
          exists: false,
        };
      }
    }),
  );

  const issueById = new Map(issueViews.map((entry) => [entry.id, entry]));
  const taskIds = new Set(plan.tasks.map((task) => task.memoryId));
  const taskIndexById = new Map(plan.tasks.map((task, index) => [task.memoryId, index]));
  const blockedEdges: Array<{ from: number; to: number }> = [];
  const dependenciesByTask = Array.from({ length: plan.tasks.length }, () => new Set<number>());

  for (const [taskIndex, task] of plan.tasks.entries()) {
    const issue = issueById.get(task.memoryId);
    for (const dep of issue?.deps ?? []) {
      if (dep.depType !== 'blocks' || !dep.dependsOnId) continue;
      const depIndex = taskIndexById.get(dep.dependsOnId);
      if (depIndex === undefined) continue;
      if (depIndex === taskIndex) continue;
      if (dependenciesByTask[taskIndex].has(depIndex + 1)) continue;

      dependenciesByTask[taskIndex].add(depIndex + 1);
      blockedEdges.push({
        from: depIndex + 1,
        to: taskIndex + 1,
      });
    }
  }

  const cycles = await memory(deps, 'cycles', { feature }) as MemoryCyclesResult;
  const relevantCycles = cycles.filter((cycle) => cycle.some((id) => taskIds.has(id)));

  const mermaidLines: string[] = [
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
  } else {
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

export async function handleResume(
  deps: CommandHandlerDeps,
  _args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const featureHint = deps.stateMachine.getFeature() ?? undefined;
  const bootstrap = await memory(
    deps,
    'resume-bootstrap',
    featureHint ? { feature: featureHint, limit: 8 } : { limit: 8 },
  ) as ResumeBootstrapResult;

  const feature = typeof bootstrap.feature === 'string' ? bootstrap.feature : '';
  const phase = typeof bootstrap.phase === 'string' ? bootstrap.phase : '';
  if (
    feature
    && (phase === 'discuss' || phase === 'plan' || phase === 'implement' || phase === 'verify' || phase === 'review' || phase === 'ship')
  ) {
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

export async function handleSync(
  deps: CommandHandlerDeps,
  _args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const synced = await memory(deps, 'sync', {});
  streamer.heading('Memory Sync');
  streamer.markdown('Exported memory data and staged `.cnogo/issues.jsonl`.\n\n');
  streamer.code('json', JSON.stringify(synced, null, 2));
  streamer.progress('Sync completed');
}

export async function handleDebug(
  deps: CommandHandlerDeps,
  args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const summary = args.trim();
  if (!summary) {
    streamer.error('Usage: /debug <error description or file:line>');
    return;
  }

  const feature = deps.stateMachine.getFeature() ?? `debug-${Date.now().toString(36)}`;
  const issue = await memory(deps, 'create', {
    title: `Debug: ${summary}`,
    description: summary,
    type: 'bug',
    feature,
    phase: 'implement',
    labels: ['debug'],
  }) as { id: string };

  streamer.heading('Debug Investigation');
  streamer.markdown(`Created bug issue \`${issue.id}\` for investigation.\n`);
  streamer.progress('Debugger task registered in memory');
}

export async function handleInit(
  deps: CommandHandlerDeps,
  _args: string,
  streamer: ResponseStreamer,
  _context: vscode.ChatContext,
  _token: vscode.CancellationToken,
): Promise<void> {
  const workspaceRoot = getWorkspaceRoot();
  const init = await memory(deps, 'init', {});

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

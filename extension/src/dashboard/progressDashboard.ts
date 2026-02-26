import * as vscode from 'vscode';
import { WorkflowStateMachine } from '../orchestrator/workflowStateMachine.js';
import { WorkflowPhase, WorkerTask, AgentStatus } from '../types/index.js';

interface DashboardData {
  phase?: WorkflowPhase;
  feature?: string | null;
  tasks?: WorkerTask[];
  agents?: AgentStatus[];
  tokenUsage?: { input: number; output: number; cost: number };
}

/**
 * WebviewPanel-based real-time progress dashboard.
 * Shows current phase, active tasks, agent status, and token usage.
 */
export class ProgressDashboard {
  private panel: vscode.WebviewPanel | undefined;
  private readonly context: vscode.ExtensionContext;
  private readonly stateMachine: WorkflowStateMachine;
  private currentData: DashboardData = {};

  constructor(context: vscode.ExtensionContext, stateMachine: WorkflowStateMachine) {
    this.context = context;
    this.stateMachine = stateMachine;
  }

  /**
   * Show or focus the dashboard panel.
   */
  show(): void {
    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.Two);
      return;
    }

    this.panel = vscode.window.createWebviewPanel(
      'cnogoDashboard',
      'cnogo Dashboard',
      vscode.ViewColumn.Two,
      { enableScripts: false, retainContextWhenHidden: true },
    );

    this.panel.onDidDispose(() => {
      this.panel = undefined;
    });

    this.refresh();
  }

  /**
   * Update dashboard with new data.
   */
  update(data: DashboardData): void {
    this.currentData = { ...this.currentData, ...data };
    this.refresh();
  }

  /**
   * Refresh the webview content.
   */
  private refresh(): void {
    if (!this.panel) return;

    const phase = this.currentData.phase ?? this.stateMachine.getPhase();
    const feature = this.currentData.feature ?? this.stateMachine.getFeature();
    const tasks = this.currentData.tasks ?? [];
    const agents = this.currentData.agents ?? [];
    const tokenUsage = this.currentData.tokenUsage ?? { input: 0, output: 0, cost: 0 };

    this.panel.webview.html = this.getHtml(phase, feature, tasks, agents, tokenUsage);
  }

  private getHtml(
    phase: WorkflowPhase,
    feature: string | null,
    tasks: WorkerTask[],
    agents: AgentStatus[],
    tokenUsage: { input: number; output: number; cost: number },
  ): string {
    const phaseColors: Record<WorkflowPhase, string> = {
      idle: '#666',
      discuss: '#4a9eff',
      plan: '#9b59b6',
      implement: '#f39c12',
      verify: '#e74c3c',
      review: '#2ecc71',
      ship: '#1abc9c',
    };

    const phases: WorkflowPhase[] = ['idle', 'discuss', 'plan', 'implement', 'verify', 'review', 'ship'];
    const phaseIndicator = phases.map((p) => {
      const active = p === phase;
      const color = active ? phaseColors[p] : '#333';
      const weight = active ? 'bold' : 'normal';
      return `<span style="color:${color};font-weight:${weight};padding:4px 8px;${active ? 'border-bottom:2px solid ' + color : ''}">${p}</span>`;
    }).join(' → ');

    const completedTasks = tasks.filter((t) => t.state === 'done').length;
    const totalTasks = tasks.length;
    const safeFeature = this.escapeHtml(feature ?? 'none');

    const taskRows = tasks.map((t) => {
      const stateIcon: Record<string, string> = { queued: '⏳', running: '🔄', done: '✅', failed: '❌', skipped: '⏭️' };
      const safeTitle = this.escapeHtml(t.title);
      const safeState = this.escapeHtml(t.state);
      const safeActor = this.escapeHtml(t.actor);
      return `<tr>
        <td>${stateIcon[t.state] ?? '?'} ${safeTitle}</td>
        <td>${safeState}</td>
        <td>${safeActor}</td>
        <td>${t.attempt}</td>
      </tr>`;
    }).join('');

    const agentRows = agents.map((a) => {
      const stateIcon: Record<string, string> = { idle: '💤', working: '🔧', stalled: '⚠️', done: '✅' };
      const safeName = this.escapeHtml(a.name);
      const safeState = this.escapeHtml(a.state);
      const safeTaskId = this.escapeHtml(a.taskId ?? '-');
      return `<tr>
        <td>${stateIcon[a.state] ?? '?'} ${safeName}</td>
        <td>${safeState}</td>
        <td>${safeTaskId}</td>
        <td>${a.turns}</td>
      </tr>`;
    }).join('');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>cnogo Dashboard</title>
  <style>
    body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); background: var(--vscode-editor-background); padding: 16px; margin: 0; }
    h1 { font-size: 1.4em; margin-bottom: 8px; }
    h2 { font-size: 1.1em; margin-top: 20px; margin-bottom: 8px; border-bottom: 1px solid var(--vscode-panel-border); padding-bottom: 4px; }
    .phase-bar { font-size: 0.9em; margin: 12px 0; padding: 8px; background: var(--vscode-editor-inactiveSelectionBackground); border-radius: 4px; text-align: center; }
    .stats { display: flex; gap: 16px; margin: 12px 0; }
    .stat-card { flex: 1; padding: 12px; background: var(--vscode-editor-inactiveSelectionBackground); border-radius: 4px; text-align: center; }
    .stat-value { font-size: 1.5em; font-weight: bold; }
    .stat-label { font-size: 0.8em; opacity: 0.7; }
    table { width: 100%; border-collapse: collapse; font-size: 0.85em; }
    th, td { padding: 6px 8px; text-align: left; border-bottom: 1px solid var(--vscode-panel-border); }
    th { font-weight: bold; opacity: 0.8; }
    .feature-name { color: var(--vscode-textLink-foreground); }
  </style>
</head>
<body>
  <h1>cnogo Workflow Dashboard</h1>

  <div class="phase-bar">${phaseIndicator}</div>

    <div class="stats">
      <div class="stat-card">
      <div class="stat-value feature-name">${safeFeature}</div>
      <div class="stat-label">Feature</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${completedTasks}/${totalTasks}</div>
      <div class="stat-label">Tasks</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">$${tokenUsage.cost.toFixed(4)}</div>
      <div class="stat-label">Cost</div>
    </div>
  </div>

  ${tasks.length > 0 ? `
  <h2>Tasks</h2>
  <table>
    <thead><tr><th>Task</th><th>State</th><th>Actor</th><th>Attempt</th></tr></thead>
    <tbody>${taskRows}</tbody>
  </table>
  ` : ''}

  ${agents.length > 0 ? `
  <h2>Agents</h2>
  <table>
    <thead><tr><th>Agent</th><th>State</th><th>Task</th><th>Turns</th></tr></thead>
    <tbody>${agentRows}</tbody>
  </table>
  ` : ''}

  <div style="margin-top:16px;font-size:0.75em;opacity:0.5;">
    Tokens: ${tokenUsage.input.toLocaleString()} in / ${tokenUsage.output.toLocaleString()} out
  </div>
</body>
</html>`;
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}

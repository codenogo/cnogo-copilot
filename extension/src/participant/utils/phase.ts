import * as vscode from 'vscode';
import type { WorkflowStateMachine } from '../../orchestrator/workflowStateMachine.js';
import type { ResponseStreamer } from '../responseStreamer.js';
import type { WorkflowPhase } from '../../types/index.js';

export interface PhaseDeps {
  stateMachine: WorkflowStateMachine;
}

export async function transitionPhase(
  deps: PhaseDeps,
  to: WorkflowPhase,
  feature: string,
  streamer: ResponseStreamer,
  options: { guardPlanNumber?: number } = {},
): Promise<boolean> {
  const result = await deps.stateMachine.transition(to, feature, options);
  if (!result.ok) {
    streamer.error(`Phase transition failed: ${result.error}`);
    return false;
  }
  streamer.phase(to, feature);
  return true;
}

export function getWorkspaceRoot(): string {
  const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!workspaceRoot) {
    throw new Error('No workspace folder open');
  }
  return workspaceRoot;
}

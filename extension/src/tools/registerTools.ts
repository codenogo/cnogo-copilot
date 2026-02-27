import * as vscode from 'vscode';
import { DiagnosticsTool } from './diagnosticsTool.js';
import { FileAnalysisTool } from './fileAnalysisTool.js';
import { TestRunnerTool } from './testRunnerTool.js';
import { TerminalTool } from './terminalTool.js';
import { GitTool } from './gitTool.js';
import { ReviewAnnotationTool } from './reviewAnnotationTool.js';
import { ArtifactTool } from './artifactTool.js';
import { MemoryQueryTool } from './memoryQueryTool.js';
import { MemoryCommandTool } from './memoryCommandTool.js';
import type { MemoryService } from '../memory/memoryService.js';
import type { MemoryCommandName } from '../memory/core/types.js';

interface ToolDependencies {
  memoryService: MemoryService;
}

const MEMORY_TOOL_MAPPINGS: Array<{ toolId: string; command: MemoryCommandName }> = [
  { toolId: 'memory_create', command: 'create' },
  { toolId: 'memory_show', command: 'show' },
  { toolId: 'memory_list', command: 'list' },
  { toolId: 'memory_claim', command: 'claim' },
  { toolId: 'memory_report_done', command: 'report-done' },
  { toolId: 'memory_close', command: 'close' },
  { toolId: 'memory_release', command: 'release' },
  { toolId: 'memory_update', command: 'update' },
  { toolId: 'memory_history', command: 'history' },
  { toolId: 'memory_takeover', command: 'takeover' },
  { toolId: 'memory_ready', command: 'ready' },
  { toolId: 'memory_prime', command: 'prime' },
  { toolId: 'memory_stats', command: 'stats' },
  { toolId: 'memory_stalled', command: 'stalled' },
  { toolId: 'memory_checkpoint', command: 'checkpoint' },
  { toolId: 'memory_add_dep', command: 'add-dep' },
  { toolId: 'memory_remove_dep', command: 'remove-dep' },
  { toolId: 'memory_graph', command: 'graph' },
  { toolId: 'memory_cycles', command: 'cycles' },
  { toolId: 'memory_phase_get', command: 'phase-get' },
  { toolId: 'memory_phase_set', command: 'phase-set' },
  { toolId: 'memory_sync', command: 'sync' },
  { toolId: 'memory_import', command: 'import' },
  { toolId: 'memory_export', command: 'export' },
  { toolId: 'memory_session_setup', command: 'session-setup' },
  { toolId: 'memory_session_status', command: 'session-status' },
  { toolId: 'memory_session_merge', command: 'session-merge' },
  { toolId: 'memory_session_cleanup', command: 'session-cleanup' },
  { toolId: 'memory_session_reconcile', command: 'session-reconcile' },
];

export function registerAllTools(_context: vscode.ExtensionContext, deps: ToolDependencies): vscode.Disposable[] {
  const disposables: vscode.Disposable[] = [];

  disposables.push(vscode.lm.registerTool('cnogo_getDiagnostics', new DiagnosticsTool()));
  disposables.push(vscode.lm.registerTool('cnogo_analyzeFile', new FileAnalysisTool()));
  disposables.push(vscode.lm.registerTool('cnogo_runTests', new TestRunnerTool()));
  disposables.push(vscode.lm.registerTool('cnogo_terminal', new TerminalTool()));
  disposables.push(vscode.lm.registerTool('cnogo_git', new GitTool()));
  disposables.push(vscode.lm.registerTool('cnogo_annotate', new ReviewAnnotationTool()));
  disposables.push(vscode.lm.registerTool('cnogo_artifact', new ArtifactTool()));

  for (const mapping of MEMORY_TOOL_MAPPINGS) {
    disposables.push(vscode.lm.registerTool(mapping.toolId, new MemoryCommandTool(mapping.toolId, mapping.command, deps.memoryService)));
  }

  // Backward-compatible alias used by existing prompt contracts.
  disposables.push(vscode.lm.registerTool('cnogo_memoryQuery', new MemoryQueryTool(deps.memoryService)));

  return disposables;
}

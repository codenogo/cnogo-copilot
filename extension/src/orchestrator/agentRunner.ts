import * as vscode from 'vscode';
import type { AgentModel, AgentName } from '../types/index.js';
import { HandoffManager } from './handoffManager.js';
import { AgentProfileLoader } from './agentProfiles.js';

export interface AgentRunInput {
  agentName: AgentName;
  task: string;
  context?: Record<string, unknown>;
  maxTurns?: number;
  toolMode?: 'auto' | 'required';
  strictToolAvailability?: boolean;
}

export interface AgentRunResult {
  ok: boolean;
  text: string;
  error?: string;
  turns: number;
  toolCalls: number;
  invokedTools: string[];
  missingTools: string[];
  profilePath: string;
  model: {
    id: string;
    name: string;
    vendor: string;
    family: string;
    version: string;
  };
}

const MODEL_HINTS: Record<AgentModel, string[]> = {
  opus: ['opus', 'claude-opus', 'claude 3 opus'],
  sonnet: ['sonnet', 'claude-sonnet', 'claude 3.5 sonnet', 'claude 3 sonnet'],
  haiku: ['haiku', 'claude-haiku', 'claude 3 haiku'],
  'gpt-4o': ['gpt-4o', 'gpt4o', '4o'],
  'o4-mini': ['o4-mini', 'o4 mini', 'o4mini'],
};

function modelScore(model: vscode.LanguageModelChat, preferred: AgentModel): number {
  const haystack = `${model.id} ${model.name} ${model.vendor} ${model.family} ${model.version}`.toLowerCase();
  const hints = MODEL_HINTS[preferred];
  let score = 0;

  for (const hint of hints) {
    if (haystack.includes(hint.toLowerCase())) {
      score += 100;
    }
  }

  if ((preferred === 'opus' || preferred === 'sonnet' || preferred === 'haiku') && haystack.includes('claude')) {
    score += 20;
  }
  if ((preferred === 'gpt-4o' || preferred === 'o4-mini') && haystack.includes('gpt')) {
    score += 20;
  }
  if (model.vendor.toLowerCase().includes('copilot')) {
    score += 5;
  }

  return score;
}

function collectText(parts: vscode.LanguageModelTextPart[]): string {
  return parts.map((part) => part.value).join('');
}

function buildPrompt(task: string, context: Record<string, unknown> | undefined, agentInstructions: string): string {
  const sections = [
    'Follow your agent instructions exactly and execute the task.',
    '## Agent Instructions',
    agentInstructions,
    '## Task',
    task,
  ];

  if (context && Object.keys(context).length > 0) {
    sections.push('## Context');
    sections.push(JSON.stringify(context, null, 2));
  }

  return sections.join('\n\n');
}

function toModelInfo(model: vscode.LanguageModelChat): AgentRunResult['model'] {
  return {
    id: model.id,
    name: model.name,
    vendor: model.vendor,
    family: model.family,
    version: model.version,
  };
}

export class AgentRunner {
  private readonly profileLoader: AgentProfileLoader;

  constructor(workspaceRoot: string | undefined, handoffManager: HandoffManager) {
    this.profileLoader = new AgentProfileLoader(workspaceRoot, handoffManager);
  }

  async run(input: AgentRunInput, token: vscode.CancellationToken): Promise<AgentRunResult> {
    const profile = await this.profileLoader.load(input.agentName);
    const availableTools = vscode.lm.tools;
    const enabledTools = availableTools
      .filter((tool) => profile.tools.includes(tool.name))
      .map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
      }));
    const missingTools = profile.tools.filter((name) => !availableTools.some((tool) => tool.name === name));
    const model = await this.selectModel(profile.model);

    const strictToolAvailability = input.strictToolAvailability ?? true;
    if (strictToolAvailability && missingTools.length > 0) {
      return {
        ok: false,
        text: '',
        error: `Agent profile requires unavailable tools: ${missingTools.join(', ')}`,
        turns: 0,
        toolCalls: 0,
        invokedTools: [],
        missingTools,
        profilePath: profile.sourcePath,
        model: toModelInfo(model),
      };
    }

    const messages: vscode.LanguageModelChatMessage[] = [
      vscode.LanguageModelChatMessage.User(buildPrompt(input.task, input.context, profile.prompt), input.agentName),
    ];

    const maxTurns = Math.max(1, Math.min(input.maxTurns ?? profile.maxTurns, 50));
    const toolMode = input.toolMode ?? 'auto';
    const invokedTools: string[] = [];
    let toolCalls = 0;
    let lastText = '';

    for (let turn = 1; turn <= maxTurns; turn += 1) {
      const response = await model.sendRequest(
        messages,
        {
          justification: `Run ${input.agentName} for workflow task execution`,
          tools: enabledTools.length > 0 ? enabledTools : undefined,
          toolMode: enabledTools.length > 0
            ? (toolMode === 'required'
              ? vscode.LanguageModelChatToolMode.Required
              : vscode.LanguageModelChatToolMode.Auto)
            : undefined,
        },
        token,
      );

      const textParts: vscode.LanguageModelTextPart[] = [];
      const callParts: vscode.LanguageModelToolCallPart[] = [];
      for await (const chunk of response.stream) {
        if (chunk instanceof vscode.LanguageModelTextPart) {
          textParts.push(chunk);
        } else if (chunk instanceof vscode.LanguageModelToolCallPart) {
          callParts.push(chunk);
        }
      }

      lastText = collectText(textParts).trim();

      if (callParts.length === 0) {
        return {
          ok: true,
          text: lastText,
          turns: turn,
          toolCalls,
          invokedTools,
          missingTools,
          profilePath: profile.sourcePath,
          model: toModelInfo(model),
        };
      }

      toolCalls += callParts.length;

      messages.push(
        vscode.LanguageModelChatMessage.Assistant(
          [...textParts, ...callParts],
          input.agentName,
        ),
      );

      for (const call of callParts) {
        let toolResult: vscode.LanguageModelToolResult;
        try {
          const result = await vscode.lm.invokeTool(
            call.name,
            {
              toolInvocationToken: undefined,
              input: call.input,
            },
            token,
          );
          toolResult = result;
          invokedTools.push(call.name);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          toolResult = new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart(`Tool invocation failed for ${call.name}: ${message}`),
          ]);
        }

        messages.push(
          vscode.LanguageModelChatMessage.User(
            [new vscode.LanguageModelToolResultPart(call.callId, toolResult.content)],
            input.agentName,
          ),
        );
      }
    }

    return {
      ok: false,
      text: lastText,
      error: `Agent exceeded max turns (${maxTurns})`,
      turns: maxTurns,
      toolCalls,
      invokedTools,
      missingTools,
      profilePath: profile.sourcePath,
      model: toModelInfo(model),
    };
  }

  private async selectModel(preferred: AgentModel): Promise<vscode.LanguageModelChat> {
    const models = await vscode.lm.selectChatModels();
    if (models.length === 0) {
      throw new Error('No language models available in this VS Code session');
    }

    const ranked = [...models].sort((a, b) => modelScore(b, preferred) - modelScore(a, preferred));
    return ranked[0];
  }
}

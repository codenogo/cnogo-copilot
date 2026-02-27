import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = {
  tools: [] as Array<{ name: string; description: string; inputSchema?: object }>,
  models: [] as Array<{
    id: string;
    name: string;
    vendor: string;
    family: string;
    version: string;
    maxInputTokens: number;
    sendRequest: ReturnType<typeof vi.fn>;
  }>,
  invokeTool: vi.fn(),
  selectChatModels: vi.fn(async () => [] as unknown[]),
};

const classes = vi.hoisted(() => {
  class MockTextPart {
    value: string;
    constructor(value: string) {
      this.value = value;
    }
  }

  class MockToolCallPart {
    callId: string;
    name: string;
    input: object;
    constructor(callId: string, name: string, input: object) {
      this.callId = callId;
      this.name = name;
      this.input = input;
    }
  }

  class MockToolResult {
    content: unknown[];
    constructor(content: unknown[]) {
      this.content = content;
    }
  }

  class MockToolResultPart {
    callId: string;
    content: unknown[];
    constructor(callId: string, content: unknown[]) {
      this.callId = callId;
      this.content = content;
    }
  }

  return {
    MockTextPart,
    MockToolCallPart,
    MockToolResult,
    MockToolResultPart,
  };
});

vi.mock('vscode', () => {
  return {
    lm: {
      get tools() {
        return mockState.tools;
      },
      selectChatModels: (...args: unknown[]) => mockState.selectChatModels(...args),
      invokeTool: (...args: unknown[]) => mockState.invokeTool(...args),
    },
    LanguageModelChatMessage: {
      User: (content: unknown, name?: string) => ({ role: 1, content, name }),
      Assistant: (content: unknown, name?: string) => ({ role: 2, content, name }),
    },
    LanguageModelChatToolMode: {
      Auto: 1,
      Required: 2,
    },
    LanguageModelTextPart: classes.MockTextPart,
    LanguageModelToolCallPart: classes.MockToolCallPart,
    LanguageModelToolResult: classes.MockToolResult,
    LanguageModelToolResultPart: classes.MockToolResultPart,
  };
});

import { HandoffManager } from '../../extension/src/orchestrator/handoffManager.js';
import { AgentRunner } from '../../extension/src/orchestrator/agentRunner.js';

const workspaces: string[] = [];

function createWorkspace(): string {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'cnogo-agent-runner-'));
  workspaces.push(workspace);
  return workspace;
}

function writeAgentProfile(workspace: string, name: string, tools: string[]): void {
  const dir = path.join(workspace, '.github', 'agents');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, `${name}.agent.md`),
    [
      '---',
      `name: ${name}`,
      'description: unit test profile',
      'model: sonnet',
      'tools:',
      ...tools.map((tool) => `  - ${tool}`),
      'maxTurns: 3',
      '---',
      '',
      '# Prompt',
      'Do the task.',
      '',
    ].join('\n'),
    'utf-8',
  );
}

function makeModel() {
  const sendRequest = vi.fn(async () => ({
    stream: (async function* () {
      yield new classes.MockTextPart('done');
    })(),
    text: (async function* () {
      yield 'done';
    })(),
  }));

  return {
    id: 'test-model',
    name: 'Test Model',
    vendor: 'copilot',
    family: 'sonnet',
    version: '1',
    maxInputTokens: 32000,
    sendRequest,
  };
}

beforeEach(() => {
  mockState.tools = [];
  mockState.models = [];
  mockState.invokeTool.mockReset();
  mockState.selectChatModels.mockReset();
});

afterEach(() => {
  while (workspaces.length > 0) {
    const workspace = workspaces.pop();
    if (workspace) {
      fs.rmSync(workspace, { recursive: true, force: true });
    }
  }
});

describe('AgentRunner', () => {
  it('fails fast when required tools are unavailable', async () => {
    const workspace = createWorkspace();
    writeAgentProfile(workspace, 'meridian-implementer', ['memory_claim', 'missing_tool']);

    const model = makeModel();
    mockState.models = [model];
    mockState.selectChatModels.mockResolvedValue(mockState.models);
    mockState.tools = [{ name: 'memory_claim', description: 'claim task' }];

    const runner = new AgentRunner(workspace, new HandoffManager());
    const result = await runner.run(
      {
        agentName: 'meridian-implementer',
        task: 'Implement feature',
        strictToolAvailability: true,
      },
      {} as any,
    );

    expect(result.ok).toBe(false);
    expect(result.error).toContain('unavailable tools');
    expect(result.missingTools).toEqual(['missing_tool']);
    expect(model.sendRequest).not.toHaveBeenCalled();
  });

  it('runs the model when tools are available', async () => {
    const workspace = createWorkspace();
    writeAgentProfile(workspace, 'meridian-implementer', ['memory_claim']);

    const model = makeModel();
    mockState.models = [model];
    mockState.selectChatModels.mockResolvedValue(mockState.models);
    mockState.tools = [{ name: 'memory_claim', description: 'claim task' }];

    const runner = new AgentRunner(workspace, new HandoffManager());
    const result = await runner.run(
      {
        agentName: 'meridian-implementer',
        task: 'Implement feature',
        strictToolAvailability: true,
      },
      {} as any,
    );

    expect(result.ok).toBe(true);
    expect(result.text).toBe('done');
    expect(result.turns).toBe(1);
    expect(model.sendRequest).toHaveBeenCalledTimes(1);
  });
});

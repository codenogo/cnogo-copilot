import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { AgentDefinition, AgentModel, AgentName } from '../types/index.js';
import { HandoffManager } from './handoffManager.js';

export interface AgentProfile {
  name: AgentName;
  description: string;
  model: AgentModel;
  maxTurns: number;
  tools: string[];
  handoffs: AgentName[];
  prompt: string;
  sourcePath: string;
}

type FrontmatterValue = string | string[];

interface ParsedMarkdown {
  frontmatter: Record<string, FrontmatterValue>;
  body: string;
}

const VALID_MODELS: AgentModel[] = ['opus', 'sonnet', 'haiku', 'gpt-4o', 'o4-mini'];
const VALID_AGENT_NAMES: AgentName[] = [
  'meridian-orchestrator',
  'meridian-implementer',
  'meridian-debugger',
  'meridian-resolver',
  'meridian-reviewer',
  'meridian-planner',
];

function stripQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
    || (trimmed.startsWith('\'') && trimmed.endsWith('\''))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function toStringArray(value: FrontmatterValue | undefined): string[] {
  if (!value) return [];
  if (Array.isArray(value)) return value.map((item) => item.trim()).filter((item) => item.length > 0);
  if (!value.trim()) return [];
  return [value.trim()];
}

function toAgentModel(value: string | undefined, fallback: AgentModel): AgentModel {
  if (!value) return fallback;
  return VALID_MODELS.includes(value as AgentModel) ? (value as AgentModel) : fallback;
}

function toAgentNameList(values: string[], fallback: AgentName[]): AgentName[] {
  const parsed = values
    .filter((value) => VALID_AGENT_NAMES.includes(value as AgentName))
    .map((value) => value as AgentName);
  return parsed.length > 0 ? parsed : fallback;
}

export function parseAgentMarkdown(markdown: string): ParsedMarkdown {
  const normalized = markdown.replace(/\r\n/g, '\n');
  const fmMatch = /^---\n([\s\S]*?)\n---\n?/.exec(normalized);
  if (!fmMatch) {
    return {
      frontmatter: {},
      body: normalized.trim(),
    };
  }

  const frontmatterRaw = fmMatch[1] ?? '';
  const body = normalized.slice(fmMatch[0].length).trim();
  const frontmatter: Record<string, FrontmatterValue> = {};
  let listKey: string | null = null;

  for (const rawLine of frontmatterRaw.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (kv) {
      const key = kv[1];
      const value = kv[2] ?? '';
      if (value.length === 0) {
        frontmatter[key] = [];
        listKey = key;
      } else {
        frontmatter[key] = stripQuotes(value);
        listKey = null;
      }
      continue;
    }

    const listItem = /^-\s+(.*)$/.exec(line);
    if (listItem && listKey) {
      const current = frontmatter[listKey];
      if (Array.isArray(current)) {
        current.push(stripQuotes(listItem[1] ?? ''));
      } else {
        frontmatter[listKey] = [stripQuotes(listItem[1] ?? '')];
      }
    }
  }

  return {
    frontmatter,
    body,
  };
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function fallbackFromDefinition(agentName: AgentName, definition: AgentDefinition): AgentProfile {
  return {
    name: agentName,
    description: definition.role,
    model: definition.model,
    maxTurns: definition.maxTurns,
    tools: [...definition.tools],
    handoffs: [...definition.handoffs],
    prompt: definition.role,
    sourcePath: '[fallback:handoff-manager]',
  };
}

export class AgentProfileLoader {
  private readonly workspaceRoot: string | undefined;
  private readonly handoffManager: HandoffManager;

  constructor(workspaceRoot: string | undefined, handoffManager: HandoffManager) {
    this.workspaceRoot = workspaceRoot;
    this.handoffManager = handoffManager;
  }

  async load(agentName: AgentName): Promise<AgentProfile> {
    const definition = this.handoffManager.getAgent(agentName);
    if (!definition) {
      throw new Error(`Unknown agent: ${agentName}`);
    }

    if (!this.workspaceRoot) {
      return fallbackFromDefinition(agentName, definition);
    }

    const candidatePaths = [
      path.join(this.workspaceRoot, '.github', 'agents', `${agentName}.agent.md`),
      path.join(this.workspaceRoot, '.claude', 'agents', `${agentName.replace(/^meridian-/, '')}.md`),
    ];

    let sourcePath: string | null = null;
    for (const candidate of candidatePaths) {
      if (await fileExists(candidate)) {
        sourcePath = candidate;
        break;
      }
    }

    if (!sourcePath) {
      return fallbackFromDefinition(agentName, definition);
    }

    const content = await fs.readFile(sourcePath, 'utf-8');
    const parsed = parseAgentMarkdown(content);
    const frontmatter = parsed.frontmatter;

    const description = typeof frontmatter.description === 'string'
      ? frontmatter.description
      : definition.role;
    const model = toAgentModel(
      typeof frontmatter.model === 'string' ? frontmatter.model : undefined,
      definition.model,
    );

    const maxTurnsRaw = typeof frontmatter.maxTurns === 'string'
      ? Number.parseInt(frontmatter.maxTurns, 10)
      : Number.NaN;
    const maxTurns = Number.isFinite(maxTurnsRaw) && maxTurnsRaw > 0
      ? maxTurnsRaw
      : definition.maxTurns;

    const tools = (() => {
      const parsedTools = toStringArray(frontmatter.tools);
      return parsedTools.length > 0 ? parsedTools : [...definition.tools];
    })();

    const handoffs = toAgentNameList(toStringArray(frontmatter.handoffs), definition.handoffs);

    return {
      name: agentName,
      description,
      model,
      maxTurns,
      tools,
      handoffs,
      prompt: parsed.body || definition.role,
      sourcePath,
    };
  }
}

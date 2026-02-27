"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgentProfileLoader = void 0;
exports.parseAgentMarkdown = parseAgentMarkdown;
const node_fs_1 = require("node:fs");
const node_path_1 = __importDefault(require("node:path"));
const VALID_MODELS = ['opus', 'sonnet', 'haiku', 'gpt-4o', 'o4-mini'];
const VALID_AGENT_NAMES = [
    'meridian-orchestrator',
    'meridian-implementer',
    'meridian-debugger',
    'meridian-resolver',
    'meridian-reviewer',
    'meridian-planner',
];
function stripQuotes(value) {
    const trimmed = value.trim();
    if ((trimmed.startsWith('"') && trimmed.endsWith('"'))
        || (trimmed.startsWith('\'') && trimmed.endsWith('\''))) {
        return trimmed.slice(1, -1).trim();
    }
    return trimmed;
}
function toStringArray(value) {
    if (!value)
        return [];
    if (Array.isArray(value))
        return value.map((item) => item.trim()).filter((item) => item.length > 0);
    if (!value.trim())
        return [];
    return [value.trim()];
}
function toAgentModel(value, fallback) {
    if (!value)
        return fallback;
    return VALID_MODELS.includes(value) ? value : fallback;
}
function toAgentNameList(values, fallback) {
    const parsed = values
        .filter((value) => VALID_AGENT_NAMES.includes(value))
        .map((value) => value);
    return parsed.length > 0 ? parsed : fallback;
}
function parseAgentMarkdown(markdown) {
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
    const frontmatter = {};
    let listKey = null;
    for (const rawLine of frontmatterRaw.split('\n')) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#'))
            continue;
        const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
        if (kv) {
            const key = kv[1];
            const value = kv[2] ?? '';
            if (value.length === 0) {
                frontmatter[key] = [];
                listKey = key;
            }
            else {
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
            }
            else {
                frontmatter[listKey] = [stripQuotes(listItem[1] ?? '')];
            }
        }
    }
    return {
        frontmatter,
        body,
    };
}
async function fileExists(filePath) {
    try {
        await node_fs_1.promises.access(filePath);
        return true;
    }
    catch {
        return false;
    }
}
function fallbackFromDefinition(agentName, definition) {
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
class AgentProfileLoader {
    workspaceRoot;
    handoffManager;
    constructor(workspaceRoot, handoffManager) {
        this.workspaceRoot = workspaceRoot;
        this.handoffManager = handoffManager;
    }
    async load(agentName) {
        const definition = this.handoffManager.getAgent(agentName);
        if (!definition) {
            throw new Error(`Unknown agent: ${agentName}`);
        }
        if (!this.workspaceRoot) {
            return fallbackFromDefinition(agentName, definition);
        }
        const candidatePaths = [
            node_path_1.default.join(this.workspaceRoot, '.github', 'agents', `${agentName}.agent.md`),
            node_path_1.default.join(this.workspaceRoot, '.claude', 'agents', `${agentName.replace(/^meridian-/, '')}.md`),
        ];
        let sourcePath = null;
        for (const candidate of candidatePaths) {
            if (await fileExists(candidate)) {
                sourcePath = candidate;
                break;
            }
        }
        if (!sourcePath) {
            return fallbackFromDefinition(agentName, definition);
        }
        const content = await node_fs_1.promises.readFile(sourcePath, 'utf-8');
        const parsed = parseAgentMarkdown(content);
        const frontmatter = parsed.frontmatter;
        const description = typeof frontmatter.description === 'string'
            ? frontmatter.description
            : definition.role;
        const model = toAgentModel(typeof frontmatter.model === 'string' ? frontmatter.model : undefined, definition.model);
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
exports.AgentProfileLoader = AgentProfileLoader;
//# sourceMappingURL=agentProfiles.js.map
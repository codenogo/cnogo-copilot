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
exports.AgentRunner = void 0;
const vscode = __importStar(require("vscode"));
const agentProfiles_js_1 = require("./agentProfiles.js");
const MODEL_HINTS = {
    opus: ['opus', 'claude-opus', 'claude 3 opus'],
    sonnet: ['sonnet', 'claude-sonnet', 'claude 3.5 sonnet', 'claude 3 sonnet'],
    haiku: ['haiku', 'claude-haiku', 'claude 3 haiku'],
    'gpt-4o': ['gpt-4o', 'gpt4o', '4o'],
    'o4-mini': ['o4-mini', 'o4 mini', 'o4mini'],
};
function modelScore(model, preferred) {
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
function collectText(parts) {
    return parts.map((part) => part.value).join('');
}
function buildPrompt(task, context, agentInstructions) {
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
function toModelInfo(model) {
    return {
        id: model.id,
        name: model.name,
        vendor: model.vendor,
        family: model.family,
        version: model.version,
    };
}
class AgentRunner {
    profileLoader;
    constructor(workspaceRoot, handoffManager) {
        this.profileLoader = new agentProfiles_js_1.AgentProfileLoader(workspaceRoot, handoffManager);
    }
    async run(input, token) {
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
        const messages = [
            vscode.LanguageModelChatMessage.User(buildPrompt(input.task, input.context, profile.prompt), input.agentName),
        ];
        const maxTurns = Math.max(1, Math.min(input.maxTurns ?? profile.maxTurns, 50));
        const toolMode = input.toolMode ?? 'auto';
        const invokedTools = [];
        let toolCalls = 0;
        let lastText = '';
        for (let turn = 1; turn <= maxTurns; turn += 1) {
            const response = await model.sendRequest(messages, {
                justification: `Run ${input.agentName} for workflow task execution`,
                tools: enabledTools.length > 0 ? enabledTools : undefined,
                toolMode: enabledTools.length > 0
                    ? (toolMode === 'required'
                        ? vscode.LanguageModelChatToolMode.Required
                        : vscode.LanguageModelChatToolMode.Auto)
                    : undefined,
            }, token);
            const textParts = [];
            const callParts = [];
            for await (const chunk of response.stream) {
                if (chunk instanceof vscode.LanguageModelTextPart) {
                    textParts.push(chunk);
                }
                else if (chunk instanceof vscode.LanguageModelToolCallPart) {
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
            messages.push(vscode.LanguageModelChatMessage.Assistant([...textParts, ...callParts], input.agentName));
            for (const call of callParts) {
                let toolResult;
                try {
                    const result = await vscode.lm.invokeTool(call.name, {
                        toolInvocationToken: undefined,
                        input: call.input,
                    }, token);
                    toolResult = result;
                    invokedTools.push(call.name);
                }
                catch (error) {
                    const message = error instanceof Error ? error.message : String(error);
                    toolResult = new vscode.LanguageModelToolResult([
                        new vscode.LanguageModelTextPart(`Tool invocation failed for ${call.name}: ${message}`),
                    ]);
                }
                messages.push(vscode.LanguageModelChatMessage.User([new vscode.LanguageModelToolResultPart(call.callId, toolResult.content)], input.agentName));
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
    async selectModel(preferred) {
        const models = await vscode.lm.selectChatModels();
        if (models.length === 0) {
            throw new Error('No language models available in this VS Code session');
        }
        const ranked = [...models].sort((a, b) => modelScore(b, preferred) - modelScore(a, preferred));
        return ranked[0];
    }
}
exports.AgentRunner = AgentRunner;
//# sourceMappingURL=agentRunner.js.map
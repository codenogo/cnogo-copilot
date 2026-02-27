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
exports.handleResearch = handleResearch;
const vscode = __importStar(require("vscode"));
const phase_js_1 = require("../utils/phase.js");
async function handleResearch(_deps, args, streamer, _context, _token) {
    const topic = args.trim();
    if (!topic) {
        streamer.error('Usage: /research <topic>');
        return;
    }
    const workspaceRoot = (0, phase_js_1.getWorkspaceRoot)();
    const slug = topic
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')
        .slice(0, 64) || `research-${Date.now().toString(36)}`;
    const dir = vscode.Uri.file(`${workspaceRoot}/docs/planning/work/research/${slug}`);
    await vscode.workspace.fs.createDirectory(dir);
    const timestamp = new Date().toISOString();
    const md = [
        `# Research: ${topic}`,
        '',
        `- Timestamp: ${timestamp}`,
        '- Status: initialized',
        '',
        '## Sources',
        '- TODO',
        '',
        '## Notes',
        '- TODO',
        '',
    ].join('\n');
    const json = {
        schemaVersion: 1,
        topic,
        slug,
        timestamp,
        mode: 'local',
        sources: [],
        summary: [],
        recommendation: '',
    };
    await vscode.workspace.fs.writeFile(vscode.Uri.file(`${workspaceRoot}/docs/planning/work/research/${slug}/RESEARCH.md`), Buffer.from(md, 'utf-8'));
    await vscode.workspace.fs.writeFile(vscode.Uri.file(`${workspaceRoot}/docs/planning/work/research/${slug}/RESEARCH.json`), Buffer.from(`${JSON.stringify(json, null, 2)}\n`, 'utf-8'));
    streamer.heading(`Research: ${topic}`);
    streamer.markdown(`Initialized research artifacts at \`docs/planning/work/research/${slug}\`.\n`);
    streamer.progress('Research scaffold created');
}
//# sourceMappingURL=researchHandler.js.map
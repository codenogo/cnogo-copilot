#!/usr/bin/env node
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_process_1 = __importDefault(require("node:process"));
const dispatch_js_1 = require("./core/dispatch.js");
const engine_js_1 = require("./core/engine.js");
const COMMANDS = [
    'init',
    'create',
    'show',
    'list',
    'claim',
    'report-done',
    'close',
    'release',
    'update',
    'history',
    'takeover',
    'ready',
    'prime',
    'stats',
    'stalled',
    'checkpoint',
    'checkpoint-store',
    'checkpoint-latest',
    'resume-bootstrap',
    'add-dep',
    'remove-dep',
    'graph',
    'cycles',
    'phase-get',
    'phase-set',
    'sync',
    'import',
    'export',
    'session-setup',
    'session-status',
    'session-merge',
    'session-cleanup',
    'session-reconcile',
    'run-start',
    'run-active',
    'run-list',
    'run-get',
    'run-snapshot',
    'run-complete',
    'agent-session-start',
    'agent-session-update',
    'agent-session-complete',
    'agent-message-send',
    'agent-message-list',
    'agent-message-read',
    'orchestrator-event',
];
function isCommand(value) {
    return COMMANDS.includes(value);
}
function printUsage() {
    node_process_1.default.stderr.write([
        'Usage: cnogo-memory <command> [args] [flags]',
        '',
        'Commands:',
        `  ${COMMANDS.join(', ')}`,
        '',
        'Common flags:',
        '  --json',
        '  --feature <slug>',
        '  --status <open|in_progress|closed>',
        '  --type <epic|plan|task|subtask|bug|quick|background>',
        '  --limit <n>',
        '',
    ].join('\n'));
}
function parseCliArgs(argv) {
    const [rawCommand, ...rest] = argv;
    if (!rawCommand || !isCommand(rawCommand)) {
        throw new Error(`Unknown or missing command: ${rawCommand ?? ''}`);
    }
    const args = {};
    const positionals = [];
    let i = 0;
    while (i < rest.length) {
        const token = rest[i];
        if (!token.startsWith('--')) {
            positionals.push(token);
            i += 1;
            continue;
        }
        const flag = token.slice(2);
        const next = rest[i + 1];
        if (!next || next.startsWith('--')) {
            args[flagToKey(flag)] = true;
            i += 1;
            continue;
        }
        args[flagToKey(flag)] = parseValue(next);
        i += 2;
    }
    mapPositionalArgs(rawCommand, positionals, args);
    return {
        command: rawCommand,
        args,
        json: args.json === true,
    };
}
function flagToKey(flag) {
    switch (flag) {
        case 'run-id': return 'runId';
        case 'base-branch': return 'baseBranch';
        case 'target-branch': return 'targetBranch';
        case 'delete-branches': return 'deleteBranches';
        default:
            return flag.replace(/-([a-z])/g, (_match, chr) => chr.toUpperCase());
    }
}
function parseValue(raw) {
    if (raw === 'true')
        return true;
    if (raw === 'false')
        return false;
    return raw;
}
function mapPositionalArgs(command, positionals, args) {
    if (command === 'create' && positionals[0] && !args.title) {
        args.title = positionals[0];
    }
    if (['show', 'claim', 'report-done', 'close', 'release', 'update', 'history', 'takeover'].includes(command)
        && positionals[0]
        && !args.id) {
        args.id = positionals[0];
    }
    if (command === 'add-dep' || command === 'remove-dep') {
        if (positionals[0] && !args.issueId)
            args.issueId = positionals[0];
        if (positionals[1] && !args.dependsOnId)
            args.dependsOnId = positionals[1];
    }
    if (command === 'phase-get' && positionals[0] && !args.feature) {
        args.feature = positionals[0];
    }
    if (command === 'phase-set') {
        if (positionals[0] && !args.feature)
            args.feature = positionals[0];
        if (positionals[1] && !args.phase)
            args.phase = positionals[1];
    }
    if (['session-status', 'session-merge', 'session-cleanup', 'session-reconcile', 'checkpoint-latest', 'resume-bootstrap'].includes(command)
        && positionals[0]
        && !args.runId) {
        args.runId = positionals[0];
    }
    if (command === 'session-setup' && positionals[0] && !args.feature) {
        args.feature = positionals[0];
    }
    if (['run-get', 'run-snapshot'].includes(command) && positionals[0] && !args.runId) {
        args.runId = positionals[0];
    }
    if (command === 'run-complete' && positionals[0] && !args.runId) {
        args.runId = positionals[0];
    }
    if (command === 'agent-session-update' && positionals[0] && !args.sessionId) {
        args.sessionId = positionals[0];
    }
    if (command === 'agent-session-complete' && positionals[0] && !args.sessionId) {
        args.sessionId = positionals[0];
    }
    if (command === 'agent-message-read' && positionals[0] && !args.id) {
        args.id = positionals[0];
    }
}
async function main() {
    try {
        if (node_process_1.default.argv.includes('--help') || node_process_1.default.argv.includes('-h')) {
            printUsage();
            node_process_1.default.exit(0);
            return;
        }
        const workspaceRoot = node_process_1.default.env.CNOGO_ROOT || node_process_1.default.cwd();
        const input = parseCliArgs(node_process_1.default.argv.slice(2));
        const engine = new engine_js_1.MemoryEngine(workspaceRoot);
        const result = await (0, dispatch_js_1.dispatchMemoryCommand)(engine, input);
        if (result.stdout) {
            node_process_1.default.stdout.write(result.stdout);
        }
        if (result.stderr) {
            node_process_1.default.stderr.write(`${result.stderr}\n`);
        }
        engine.dispose();
        node_process_1.default.exit(result.exitCode);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        node_process_1.default.stderr.write(`${message}\n\n`);
        printUsage();
        node_process_1.default.exit(1);
    }
}
void main();
//# sourceMappingURL=cli.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dispatchMemoryCommand = dispatchMemoryCommand;
const engine_js_1 = require("./engine.js");
function getString(args, ...keys) {
    for (const key of keys) {
        const value = args[key];
        if (typeof value === 'string' && value.trim().length > 0) {
            return value.trim();
        }
        if (typeof value === 'number' && Number.isFinite(value)) {
            return String(value);
        }
    }
    return undefined;
}
function getNumber(args, ...keys) {
    for (const key of keys) {
        const value = args[key];
        if (typeof value === 'number' && Number.isFinite(value)) {
            return value;
        }
        if (typeof value === 'string' && value.trim().length > 0) {
            const parsed = Number(value);
            if (Number.isFinite(parsed)) {
                return parsed;
            }
        }
    }
    return undefined;
}
function getBoolean(args, ...keys) {
    for (const key of keys) {
        const value = args[key];
        if (typeof value === 'boolean')
            return value;
        if (typeof value === 'string') {
            if (value === 'true')
                return true;
            if (value === 'false')
                return false;
        }
    }
    return undefined;
}
function getStringArray(args, ...keys) {
    for (const key of keys) {
        const value = args[key];
        if (Array.isArray(value)) {
            return value
                .map((item) => (typeof item === 'string' ? item.trim() : ''))
                .filter((item) => item.length > 0);
        }
        if (typeof value === 'string') {
            const parsed = value
                .split(',')
                .map((item) => item.trim())
                .filter((item) => item.length > 0);
            return parsed.length > 0 ? parsed : undefined;
        }
    }
    return undefined;
}
function normalizeType(value) {
    if (!value)
        return undefined;
    const valid = ['epic', 'plan', 'task', 'subtask', 'bug', 'quick', 'background'];
    return valid.includes(value) ? value : undefined;
}
function normalizeStatus(value) {
    if (!value)
        return undefined;
    const valid = ['open', 'in_progress', 'closed'];
    return valid.includes(value) ? value : undefined;
}
function normalizeState(value) {
    if (!value)
        return undefined;
    const valid = ['open', 'in_progress', 'done_by_worker', 'verified', 'closed', 'ready_to_close'];
    return valid.includes(value) ? value : undefined;
}
function normalizeIssuePhase(value) {
    if (!value)
        return undefined;
    const valid = ['discuss', 'plan', 'implement', 'review', 'ship'];
    return valid.includes(value) ? value : undefined;
}
function parseTasksArg(raw) {
    if (typeof raw === 'string') {
        try {
            const parsed = JSON.parse(raw);
            return parseTasksArg(parsed);
        }
        catch {
            return [];
        }
    }
    if (!Array.isArray(raw)) {
        return [];
    }
    const tasks = [];
    for (const item of raw) {
        if (!item || typeof item !== 'object')
            continue;
        const typed = item;
        const issueId = typeof typed.issueId === 'string' ? typed.issueId : undefined;
        const branch = typeof typed.branch === 'string' ? typed.branch : undefined;
        const worktreePath = typeof typed.worktreePath === 'string' ? typed.worktreePath : undefined;
        const mergeOrderValue = typeof typed.mergeOrder === 'number' ? typed.mergeOrder : Number(typed.mergeOrder ?? 0);
        if (!issueId || !branch || !worktreePath || !Number.isFinite(mergeOrderValue))
            continue;
        tasks.push({ issueId, branch, worktreePath, mergeOrder: mergeOrderValue });
    }
    return tasks;
}
async function dispatchMemoryCommand(engine, input) {
    const args = input.args ?? {};
    const json = input.json ?? !!getBoolean(args, 'json');
    try {
        let data;
        switch (input.command) {
            case 'init':
                data = engine.init();
                break;
            case 'create': {
                const title = getString(args, 'title', 'name');
                if (!title)
                    throw new Error('title is required');
                data = engine.create({
                    title,
                    description: getString(args, 'description', 'body'),
                    issueType: normalizeType(getString(args, 'type', 'issueType')),
                    priority: getNumber(args, 'priority'),
                    feature: getString(args, 'feature', 'featureSlug'),
                    planNumber: getString(args, 'plan', 'planNumber'),
                    parentId: getString(args, 'parent', 'parentId'),
                    phase: normalizeIssuePhase(getString(args, 'phase')),
                    labels: getStringArray(args, 'labels'),
                    metadata: (args.metadata && typeof args.metadata === 'object' ? args.metadata : undefined),
                });
                break;
            }
            case 'show': {
                const id = getString(args, 'id', 'issueId');
                if (!id)
                    throw new Error('id is required');
                data = engine.show(id);
                break;
            }
            case 'list':
                data = engine.list({
                    feature: getString(args, 'feature', 'featureSlug'),
                    status: normalizeStatus(getString(args, 'status')),
                    state: normalizeState(getString(args, 'state')),
                    type: normalizeType(getString(args, 'type', 'issueType')),
                    assignee: getString(args, 'assignee'),
                    ownerActor: getString(args, 'owner', 'ownerActor'),
                    limit: getNumber(args, 'limit'),
                });
                break;
            case 'claim': {
                const id = getString(args, 'id', 'issueId');
                if (!id)
                    throw new Error('id is required');
                data = engine.claim(id, getString(args, 'actor') ?? 'worker');
                break;
            }
            case 'report-done': {
                const id = getString(args, 'id', 'issueId');
                if (!id)
                    throw new Error('id is required');
                data = engine.reportDone(id, getString(args, 'actor') ?? 'worker');
                break;
            }
            case 'close': {
                const id = getString(args, 'id', 'issueId');
                if (!id)
                    throw new Error('id is required');
                data = engine.close(id, getString(args, 'reason') ?? 'completed', getString(args, 'actor') ?? 'leader');
                break;
            }
            case 'release': {
                const id = getString(args, 'id', 'issueId');
                if (!id)
                    throw new Error('id is required');
                data = engine.release(id, getString(args, 'actor') ?? 'leader');
                break;
            }
            case 'update': {
                const id = getString(args, 'id', 'issueId');
                if (!id)
                    throw new Error('id is required');
                data = engine.update({
                    id,
                    title: getString(args, 'title'),
                    description: getString(args, 'description'),
                    priority: getNumber(args, 'priority'),
                    assignee: getString(args, 'assignee'),
                    ownerActor: getString(args, 'owner', 'ownerActor'),
                    status: normalizeStatus(getString(args, 'status')),
                    state: normalizeState(getString(args, 'state')),
                    phase: normalizeIssuePhase(getString(args, 'phase')),
                    metadata: (args.metadata && typeof args.metadata === 'object' ? args.metadata : undefined),
                    actor: getString(args, 'actor'),
                });
                break;
            }
            case 'history': {
                const id = getString(args, 'id', 'issueId');
                if (!id)
                    throw new Error('id is required');
                data = engine.history(id, getNumber(args, 'limit') ?? 100);
                break;
            }
            case 'takeover': {
                const id = getString(args, 'id', 'issueId');
                if (!id)
                    throw new Error('id is required');
                const to = getString(args, 'to', 'assignee');
                if (!to)
                    throw new Error('to is required');
                data = engine.takeover(id, to, getString(args, 'reason') ?? 'manual takeover', getString(args, 'actor') ?? 'leader');
                break;
            }
            case 'ready':
                data = engine.ready({
                    feature: getString(args, 'feature', 'featureSlug'),
                    status: normalizeStatus(getString(args, 'status')),
                    state: normalizeState(getString(args, 'state')),
                    type: normalizeType(getString(args, 'type', 'issueType')),
                    limit: getNumber(args, 'limit'),
                });
                break;
            case 'prime':
                data = engine.prime({
                    feature: getString(args, 'feature', 'featureSlug'),
                    limit: getNumber(args, 'limit'),
                });
                break;
            case 'stats':
                data = engine.stats(getString(args, 'feature', 'featureSlug'));
                break;
            case 'stalled':
                data = engine.stalled({
                    feature: getString(args, 'feature', 'featureSlug'),
                    minutes: getNumber(args, 'minutes'),
                    limit: getNumber(args, 'limit'),
                });
                break;
            case 'checkpoint':
                data = engine.checkpoint(getString(args, 'feature', 'featureSlug'));
                break;
            case 'add-dep': {
                const issueId = getString(args, 'issueId', 'id');
                const dependsOnId = getString(args, 'dependsOnId', 'dependsOn', 'to');
                if (!issueId || !dependsOnId)
                    throw new Error('issueId and dependsOnId are required');
                data = engine.addDependency({
                    issueId,
                    dependsOnId,
                    depType: getString(args, 'depType', 'type') ?? 'blocks',
                });
                break;
            }
            case 'graph':
                data = engine.graph(getString(args, 'feature', 'featureSlug'));
                break;
            case 'cycles':
                data = engine.cycles(getString(args, 'feature', 'featureSlug'));
                break;
            case 'phase-get': {
                const feature = getString(args, 'feature', 'featureSlug');
                if (!feature)
                    throw new Error('feature is required');
                data = engine.phaseGet({ feature });
                break;
            }
            case 'phase-set': {
                const feature = getString(args, 'feature', 'featureSlug');
                const phase = getString(args, 'phase');
                if (!feature || !phase)
                    throw new Error('feature and phase are required');
                data = engine.phaseSet({
                    feature,
                    phase: phase,
                });
                break;
            }
            case 'sync':
                data = engine.sync({ outputPath: getString(args, 'output', 'outputPath') });
                break;
            case 'import':
                data = engine.importJsonl({ inputPath: getString(args, 'input', 'inputPath') });
                break;
            case 'export':
                data = engine.exportJsonl({ outputPath: getString(args, 'output', 'outputPath') });
                break;
            case 'session-setup': {
                const runId = getString(args, 'runId', 'run_id') ?? `run-${Date.now().toString(36)}`;
                const feature = getString(args, 'feature', 'featureSlug');
                if (!feature)
                    throw new Error('feature is required');
                data = engine.sessionSetup({
                    runId,
                    feature,
                    baseBranch: getString(args, 'baseBranch', 'base'),
                    targetBranch: getString(args, 'targetBranch', 'target'),
                    tasks: parseTasksArg(args.tasks),
                });
                break;
            }
            case 'session-status': {
                const runId = getString(args, 'runId', 'run_id');
                if (!runId)
                    throw new Error('runId is required');
                data = engine.sessionStatus({ runId });
                break;
            }
            case 'session-merge': {
                const runId = getString(args, 'runId', 'run_id');
                if (!runId)
                    throw new Error('runId is required');
                data = engine.sessionMerge({ runId });
                break;
            }
            case 'session-cleanup': {
                const runId = getString(args, 'runId', 'run_id');
                if (!runId)
                    throw new Error('runId is required');
                data = engine.sessionCleanup({
                    runId,
                    deleteBranches: getBoolean(args, 'deleteBranches', 'delete_branches') ?? false,
                });
                break;
            }
            case 'session-reconcile':
                data = engine.sessionReconcile();
                break;
            default:
                throw new Error(`Unknown command: ${input.command}`);
        }
        const commandMarkedFailure = (typeof data === 'object'
            && data !== null
            && 'ok' in data
            && data.ok === false);
        if (commandMarkedFailure) {
            const payload = data;
            const message = typeof payload.error === 'string'
                ? payload.error
                : `Command ${input.command} failed`;
            return {
                ok: false,
                exitCode: 1,
                stdout: (0, engine_js_1.formatMemoryOutput)(data, json),
                stderr: message,
                error: message,
                data,
            };
        }
        return {
            ok: true,
            exitCode: 0,
            stdout: (0, engine_js_1.formatMemoryOutput)(data, json),
            stderr: '',
            data,
        };
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
            ok: false,
            exitCode: 1,
            stdout: '',
            stderr: message,
            error: message,
        };
    }
}
//# sourceMappingURL=dispatch.js.map
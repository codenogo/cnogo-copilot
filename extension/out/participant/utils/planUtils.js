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
exports.createDefaultPlanTasks = createDefaultPlanTasks;
exports.normalizePlanTaskSeeds = normalizePlanTaskSeeds;
exports.generatePlanArtifact = generatePlanArtifact;
exports.ensurePlanTaskMemoryLinks = ensurePlanTaskMemoryLinks;
exports.syncPlanTaskDependencies = syncPlanTaskDependencies;
exports.detectLatestPlanNumber = detectLatestPlanNumber;
const vscode = __importStar(require("vscode"));
const memoryHelper_js_1 = require("./memoryHelper.js");
function parseString(value) {
    if (typeof value !== 'string')
        return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}
function parseStringArray(value, max) {
    if (!Array.isArray(value))
        return [];
    const result = [];
    for (const item of value) {
        const parsed = parseString(item);
        if (!parsed || result.includes(parsed))
            continue;
        result.push(parsed);
        if (result.length >= max)
            break;
    }
    return result;
}
function parseBlockedBy(value, taskIndex) {
    if (!Array.isArray(value))
        return [];
    const result = [];
    for (const item of value) {
        if (typeof item !== 'number' || !Number.isInteger(item))
            continue;
        if (item <= 0)
            continue;
        if (item === taskIndex + 1)
            continue;
        if (result.includes(item))
            continue;
        result.push(item);
    }
    return result;
}
function fallbackPlanTask(feature) {
    return {
        name: 'Implement core behavior',
        action: `Implement ${feature} functionality`,
        files: ['src/**'],
        verify: ['npm test --silent'],
        blockedBy: [],
        tdd: {
            required: true,
            failingVerify: ['npm test --silent'],
            passingVerify: ['npm test --silent'],
            reason: 'Guard functional behavior with tests',
        },
    };
}
async function createDefaultPlanTasks(feature) {
    return [fallbackPlanTask(feature)];
}
function normalizePlanTaskSeeds(raw, feature) {
    const fallback = [fallbackPlanTask(feature)];
    let candidateTasks = raw;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        candidateTasks = raw.tasks;
    }
    if (!Array.isArray(candidateTasks)) {
        return fallback;
    }
    const normalized = [];
    for (const [index, task] of candidateTasks.entries()) {
        if (!task || typeof task !== 'object' || Array.isArray(task))
            continue;
        const item = task;
        const name = parseString(item.name);
        const action = parseString(item.action);
        if (!name || !action)
            continue;
        const verify = parseStringArray(item.verify, 8);
        if (verify.length === 0)
            continue;
        const files = parseStringArray(item.files, 20);
        const tddInput = item.tdd && typeof item.tdd === 'object' && !Array.isArray(item.tdd)
            ? item.tdd
            : {};
        const failingVerify = parseStringArray(tddInput.failingVerify, 8);
        const passingVerify = parseStringArray(tddInput.passingVerify, 8);
        normalized.push({
            name,
            action,
            files: files.length > 0 ? files : ['src/**'],
            verify,
            blockedBy: parseBlockedBy(item.blockedBy, index),
            tdd: {
                required: typeof tddInput.required === 'boolean' ? tddInput.required : true,
                failingVerify: failingVerify.length > 0 ? failingVerify : [...verify],
                passingVerify: passingVerify.length > 0 ? passingVerify : [...verify],
                reason: parseString(tddInput.reason) ?? 'Guard functional behavior with tests',
            },
        });
        if (normalized.length >= 3)
            break;
    }
    if (normalized.length === 0)
        return fallback;
    const maxTaskIndex = normalized.length;
    return normalized.map((task, index) => ({
        ...task,
        blockedBy: task.blockedBy.filter((depIndex) => depIndex >= 1 && depIndex <= maxTaskIndex && depIndex !== index + 1),
    }));
}
async function generatePlanArtifact(deps, feature, planNumber, memoryEpicId, memoryPlanId, providedSeeds) {
    const seeds = providedSeeds && providedSeeds.length > 0
        ? providedSeeds
        : await createDefaultPlanTasks(feature);
    const tasks = [];
    for (const seed of seeds) {
        const issue = await (0, memoryHelper_js_1.memory)(deps, 'create', {
            title: seed.name,
            description: seed.action,
            type: 'task',
            feature,
            planNumber: String(planNumber).padStart(2, '0'),
            phase: 'plan',
            parentId: memoryPlanId,
        });
        tasks.push({
            ...seed,
            memoryId: issue.id,
        });
    }
    return {
        schemaVersion: 2,
        feature,
        planNumber,
        generatedAt: new Date().toISOString(),
        memoryEpicId,
        memoryPlanId,
        tasks,
    };
}
async function ensurePlanTaskMemoryLinks(deps, feature, planNumber, memoryPlanId, plan) {
    let created = 0;
    const tasks = [];
    for (const task of plan.tasks) {
        let memoryId = task.memoryId;
        let existing = false;
        if (memoryId) {
            try {
                const issue = await (0, memoryHelper_js_1.memory)(deps, 'show', { id: memoryId });
                existing = (issue.deps ?? []).some((dep) => dep.depType === 'parent-child' && dep.dependsOnId === memoryPlanId);
            }
            catch {
                existing = false;
            }
        }
        if (!existing) {
            const issue = await (0, memoryHelper_js_1.memory)(deps, 'create', {
                title: task.name,
                description: task.action,
                type: 'task',
                feature,
                planNumber: String(planNumber).padStart(2, '0'),
                phase: 'plan',
                parentId: memoryPlanId,
            });
            memoryId = issue.id;
            created++;
        }
        tasks.push({
            ...task,
            memoryId,
        });
    }
    return {
        plan: {
            ...plan,
            tasks,
        },
        created,
    };
}
async function syncPlanTaskDependencies(deps, plan) {
    const warnings = [];
    const taskIds = new Set(plan.tasks.map((task) => task.memoryId));
    const existingBlockEdges = new Map();
    const desiredBlockEdges = new Map();
    const unavailableTasks = new Set();
    for (const task of plan.tasks) {
        try {
            const issue = await (0, memoryHelper_js_1.memory)(deps, 'show', { id: task.memoryId });
            const blocks = new Set();
            for (const dep of issue.deps ?? []) {
                if (dep.depType !== 'blocks')
                    continue;
                if (!dep.dependsOnId)
                    continue;
                blocks.add(dep.dependsOnId);
            }
            existingBlockEdges.set(task.memoryId, blocks);
        }
        catch {
            warnings.push(`Task ${task.memoryId} is missing from memory; dependency sync skipped for this task.`);
            existingBlockEdges.set(task.memoryId, new Set());
            unavailableTasks.add(task.memoryId);
        }
    }
    let created = 0;
    let removed = 0;
    let skipped = 0;
    for (const [index, task] of plan.tasks.entries()) {
        const desired = new Set();
        if (!unavailableTasks.has(task.memoryId)) {
            for (const blockedIndex of task.blockedBy) {
                const requiredTask = plan.tasks[blockedIndex - 1];
                if (!requiredTask) {
                    warnings.push(`Task ${index + 1} references blockedBy ${blockedIndex}, but this plan has only ${plan.tasks.length} tasks.`);
                    continue;
                }
                if (unavailableTasks.has(requiredTask.memoryId)) {
                    warnings.push(`Task ${index + 1} depends on unavailable memory issue ${requiredTask.memoryId}; edge creation skipped.`);
                    continue;
                }
                if (!taskIds.has(requiredTask.memoryId)) {
                    warnings.push(`Task ${index + 1} dependency target ${requiredTask.memoryId} not found in plan task set.`);
                    continue;
                }
                desired.add(requiredTask.memoryId);
            }
        }
        desiredBlockEdges.set(task.memoryId, desired);
    }
    for (const [index, task] of plan.tasks.entries()) {
        if (unavailableTasks.has(task.memoryId)) {
            continue;
        }
        const taskEdges = existingBlockEdges.get(task.memoryId) ?? new Set();
        const desiredEdges = desiredBlockEdges.get(task.memoryId) ?? new Set();
        for (const desiredDependsOnId of desiredEdges) {
            if (taskEdges.has(desiredDependsOnId)) {
                skipped += 1;
                continue;
            }
            await (0, memoryHelper_js_1.memory)(deps, 'add-dep', {
                issueId: task.memoryId,
                dependsOnId: desiredDependsOnId,
                depType: 'blocks',
            });
            taskEdges.add(desiredDependsOnId);
            created += 1;
        }
        for (const existingDependsOnId of taskEdges) {
            if (!taskIds.has(existingDependsOnId))
                continue;
            if (desiredEdges.has(existingDependsOnId))
                continue;
            await (0, memoryHelper_js_1.memory)(deps, 'remove-dep', {
                issueId: task.memoryId,
                dependsOnId: existingDependsOnId,
            });
            removed += 1;
        }
    }
    return { created, removed, skipped, warnings };
}
async function detectLatestPlanNumber(artifactManager, feature) {
    let artifactDir;
    try {
        artifactDir = artifactManager.getArtifactDir(feature);
    }
    catch {
        return null;
    }
    let entries;
    try {
        entries = await vscode.workspace.fs.readDirectory(vscode.Uri.file(artifactDir));
    }
    catch {
        return null;
    }
    let latest = null;
    for (const [name, fileType] of entries) {
        if (fileType !== vscode.FileType.File)
            continue;
        const match = /^(\d{2})-PLAN\.json$/.exec(name);
        if (!match)
            continue;
        const n = Number.parseInt(match[1], 10);
        if (!Number.isInteger(n))
            continue;
        latest = latest === null ? n : Math.max(latest, n);
    }
    return latest;
}
//# sourceMappingURL=planUtils.js.map
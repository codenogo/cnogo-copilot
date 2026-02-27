"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.memory = memory;
exports.ensureEpic = ensureEpic;
exports.ensurePlan = ensurePlan;
async function memory(deps, command, args = {}, json = true) {
    const result = await deps.memoryService.execute({
        command,
        args,
        json,
    });
    if (!result.ok) {
        throw new Error((result.error ?? result.stderr) || `Memory command failed: ${command}`);
    }
    return result.data;
}
async function ensureEpic(deps, feature, title) {
    const existing = await memory(deps, 'list', {
        feature,
        type: 'epic',
        limit: 1,
        status: 'open',
    });
    if (existing.length > 0) {
        return existing[0].id;
    }
    const created = await memory(deps, 'create', {
        title,
        type: 'epic',
        feature,
        phase: 'discuss',
        labels: ['feature'],
    });
    return created.id;
}
async function ensurePlan(deps, feature, planNumber, memoryEpicId, title) {
    const requestedPlanNumber = String(planNumber).padStart(2, '0');
    const existing = await memory(deps, 'list', {
        feature,
        type: 'plan',
        status: 'open',
        limit: 100,
    });
    for (const candidate of existing) {
        if (candidate.planNumber !== requestedPlanNumber)
            continue;
        try {
            const details = await memory(deps, 'show', { id: candidate.id });
            const linkedToEpic = (details.deps ?? []).some((dep) => dep.depType === 'parent-child' && dep.dependsOnId === memoryEpicId);
            if (linkedToEpic) {
                return candidate.id;
            }
        }
        catch {
            // Ignore stale ids and continue to create a fresh plan issue.
        }
    }
    const created = await memory(deps, 'create', {
        title,
        description: `Plan ${requestedPlanNumber} for feature ${feature}`,
        type: 'plan',
        feature,
        planNumber: requestedPlanNumber,
        phase: 'plan',
        parentId: memoryEpicId,
        labels: ['plan'],
    });
    return created.id;
}
//# sourceMappingURL=memoryHelper.js.map
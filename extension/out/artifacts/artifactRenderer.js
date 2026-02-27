"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ArtifactRenderer = void 0;
class ArtifactRenderer {
    render(type, data) {
        switch (type) {
            case 'CONTEXT': return this.renderContext(data);
            case 'PLAN': return this.renderPlan(data);
            case 'SUMMARY': return this.renderSummary(data);
            case 'REVIEW': return this.renderReview(data);
            case 'VERIFY': return this.renderVerify(data);
        }
    }
    renderContext(ctx) {
        const lines = [
            `# Context: ${ctx.feature}`,
            '',
            `**Title:** ${ctx.title}`,
            `**Status:** ${ctx.status}`,
            `**Discussed:** ${ctx.discussedAt}`,
            `**Epic:** ${ctx.memoryEpicId}`,
        ];
        if (ctx.requirements?.length) {
            lines.push('', '## Requirements', ...ctx.requirements.map((r) => `- ${r}`));
        }
        if (ctx.decisions?.length) {
            lines.push('', '## Decisions');
            for (const d of ctx.decisions) {
                lines.push(``, `### ${d.question}`, `**Answer:** ${d.answer}`, `**Rationale:** ${d.rationale}`);
            }
        }
        if (ctx.constraints?.length) {
            lines.push('', '## Constraints', ...ctx.constraints.map((c) => `- ${c}`));
        }
        if (ctx.outOfScope?.length) {
            lines.push('', '## Out of Scope', ...ctx.outOfScope.map((o) => `- ${o}`));
        }
        return lines.join('\n');
    }
    renderPlan(plan) {
        const lines = [
            `# Plan ${String(plan.planNumber).padStart(2, '0')}: ${plan.feature}`,
            '',
            `**Generated:** ${plan.generatedAt}`,
            `**Epic:** ${plan.memoryEpicId}`,
            `**Plan:** ${plan.memoryPlanId}`,
            `**Tasks:** ${plan.tasks.length}`,
        ];
        for (let i = 0; i < plan.tasks.length; i++) {
            const task = plan.tasks[i];
            lines.push('', `## Task ${i}: ${task.name}`, '', `**Action:** ${task.action}`, `**Memory ID:** ${task.memoryId}`, '', '**Files:**', ...task.files.map((f) => `- \`${f}\``), '', '**Verify:**', ...task.verify.map((v) => `- \`${v}\``));
            if (task.blockedBy.length) {
                lines.push('', `**Blocked by:** ${task.blockedBy.map((b) => `Task ${b}`).join(', ')}`);
            }
            if (task.tdd.required) {
                lines.push('', '**TDD:** Required', `  Reason: ${task.tdd.reason}`);
            }
            if (task.microSteps?.length) {
                lines.push('', '**Micro-steps:**', ...task.microSteps.map((s, j) => `${j + 1}. ${s}`));
            }
        }
        return lines.join('\n');
    }
    renderSummary(summary) {
        const lines = [
            `# Summary: ${summary.feature} (Plan ${String(summary.planNumber).padStart(2, '0')})`,
            '',
            `**Run ID:** ${summary.runId}`,
            `**Status:** ${summary.status}`,
            `**Generated:** ${summary.generatedAt}`,
            '',
            '## Tasks',
            '',
            '| Task | State | Actor | Attempt |',
            '|------|-------|-------|---------|',
        ];
        for (const task of summary.tasks) {
            const stateIcon = { queued: ' ', running: '~', failed: 'x', done: '+', skipped: '-' }[task.state] ?? '?';
            lines.push(`| [${stateIcon}] ${task.title} | ${task.state} | ${task.actor} | ${task.attempt} |`);
        }
        if (summary.conflicts?.length) {
            lines.push('', '## Conflicts');
            for (const c of summary.conflicts) {
                lines.push(`- **${c.file}** (${c.severity}): tasks ${c.tasks.join(', ')}`);
            }
        }
        return lines.join('\n');
    }
    renderReview(review) {
        const lines = [
            `# Review: ${review.feature}`,
            '',
            `**Decision:** ${review.decision.toUpperCase()}`,
            `**Generated:** ${review.generatedAt}`,
        ];
        // Stage 1
        lines.push('', `## Stage 1: Spec Compliance — ${review.stage1.status.toUpperCase()}`);
        if (review.stage1.findings.length) {
            for (const f of review.stage1.findings) {
                const loc = f.line ? `${f.file}:${f.line}` : f.file;
                lines.push(`- [${f.severity.toUpperCase()}] ${loc}: ${f.message}`);
            }
        }
        else {
            lines.push('No findings.');
        }
        // Stage 2
        lines.push('', `## Stage 2: Code Quality — ${review.stage2.status.toUpperCase()}`);
        if (review.stage2.score !== undefined) {
            lines.push(`**Score:** ${review.stage2.score}/14`);
        }
        if (review.stage2.findings.length) {
            for (const f of review.stage2.findings) {
                const loc = f.line ? `${f.file}:${f.line}` : f.file;
                const axis = f.axis ? ` [${f.axis}]` : '';
                lines.push(`- [${f.severity.toUpperCase()}]${axis} ${loc}: ${f.message}`);
            }
        }
        else {
            lines.push('No findings.');
        }
        if (review.blockingReasons.length) {
            lines.push('', '## Blocking Reasons', ...review.blockingReasons.map((r) => `- ${r}`));
        }
        return lines.join('\n');
    }
    renderVerify(verify) {
        const lines = [
            `# Verification: ${verify.feature}`,
            '',
            `**Result:** ${verify.result.toUpperCase()}`,
            `**Generated:** ${verify.generatedAt}`,
            '',
            '## Evidence',
        ];
        for (const e of verify.evidence) {
            const icon = e.result === 'pass' ? '+' : 'x';
            lines.push(``, `### [${icon}] \`${e.command}\``, `Result: ${e.result}`);
            if (e.output) {
                lines.push('```', e.output, '```');
            }
        }
        return lines.join('\n');
    }
}
exports.ArtifactRenderer = ArtifactRenderer;
//# sourceMappingURL=artifactRenderer.js.map
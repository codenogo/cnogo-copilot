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
exports.CommandRouter = void 0;
const vscode = __importStar(require("vscode"));
const node_child_process_1 = require("node:child_process");
const artifactValidator_js_1 = require("../artifacts/artifactValidator.js");
class CommandRouter {
    handlers = new Map();
    deps;
    constructor(deps) {
        this.deps = deps;
        this.registerHandlers();
    }
    async handle(command, args, streamer, context, token) {
        const handler = this.handlers.get(command);
        if (!handler) {
            streamer.error(`Unknown command: /${command}`);
            return;
        }
        await handler(args, streamer, context, token);
    }
    registerHandlers() {
        this.handlers.set('discuss', this.handleDiscuss.bind(this));
        this.handlers.set('plan', this.handlePlan.bind(this));
        this.handlers.set('implement', this.handleImplement.bind(this));
        this.handlers.set('verify', this.handleVerify.bind(this));
        this.handlers.set('review', this.handleReview.bind(this));
        this.handlers.set('ship', this.handleShip.bind(this));
        this.handlers.set('quick', this.handleQuick.bind(this));
        this.handlers.set('team', this.handleTeam.bind(this));
        this.handlers.set('spawn', this.handleSpawn.bind(this));
        this.handlers.set('status', this.handleStatus.bind(this));
        this.handlers.set('resume', this.handleResume.bind(this));
        this.handlers.set('sync', this.handleSync.bind(this));
        this.handlers.set('debug', this.handleDebug.bind(this));
        this.handlers.set('init', this.handleInit.bind(this));
        this.handlers.set('research', this.handleResearch.bind(this));
        this.handlers.set('doctor', this.handleDoctor.bind(this));
    }
    parseFeatureArgs(args) {
        const parts = args.trim().split(/\s+/).filter(Boolean);
        return { feature: parts[0] ?? '', rest: parts.slice(1).join(' ') };
    }
    isValidFeatureSlug(feature) {
        if (!feature)
            return false;
        if (feature.includes('/') || feature.includes('\\') || feature.includes('..'))
            return false;
        return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(feature);
    }
    parsePlanNumber(raw) {
        if (!raw)
            return 1;
        const parsed = Number.parseInt(raw, 10);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 99) {
            return null;
        }
        return parsed;
    }
    async transitionPhase(to, feature, streamer, options = {}) {
        const result = await this.deps.stateMachine.transition(to, feature, options);
        if (!result.ok) {
            streamer.error(`Phase transition failed: ${result.error}`);
            return false;
        }
        streamer.phase(to, feature);
        return true;
    }
    getWorkspaceRoot() {
        const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        if (!workspaceRoot) {
            throw new Error('No workspace folder open');
        }
        return workspaceRoot;
    }
    async memory(command, args = {}, json = true) {
        const result = await this.deps.memoryService.execute({
            command: command,
            args,
            json,
        });
        if (!result.ok) {
            throw new Error((result.error ?? result.stderr) || `Memory command failed: ${command}`);
        }
        return result.data;
    }
    async ensureEpic(feature, title) {
        const existing = await this.memory('list', {
            feature,
            type: 'epic',
            limit: 1,
            status: 'open',
        });
        if (existing.length > 0) {
            return existing[0].id;
        }
        const created = await this.memory('create', {
            title,
            type: 'epic',
            feature,
            phase: 'discuss',
            labels: ['feature'],
        });
        return created.id;
    }
    async createDefaultPlanTasks(feature) {
        return [
            {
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
            },
        ];
    }
    async generatePlanArtifact(feature, planNumber, memoryEpicId) {
        const seeds = await this.createDefaultPlanTasks(feature);
        const tasks = [];
        for (const seed of seeds) {
            const issue = await this.memory('create', {
                title: seed.name,
                description: seed.action,
                type: 'task',
                feature,
                planNumber: String(planNumber).padStart(2, '0'),
                phase: 'plan',
                parentId: memoryEpicId,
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
            tasks,
        };
    }
    async ensurePlanTaskMemoryLinks(feature, planNumber, memoryEpicId, plan) {
        let created = 0;
        const tasks = [];
        for (const task of plan.tasks) {
            let memoryId = task.memoryId;
            let existing = false;
            if (memoryId) {
                try {
                    await this.memory('show', { id: memoryId });
                    existing = true;
                }
                catch {
                    existing = false;
                }
            }
            if (!existing) {
                const issue = await this.memory('create', {
                    title: task.name,
                    description: task.action,
                    type: 'task',
                    feature,
                    planNumber: String(planNumber).padStart(2, '0'),
                    phase: 'plan',
                    parentId: memoryEpicId,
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
    async detectLatestPlanNumber(feature) {
        let artifactDir;
        try {
            artifactDir = this.deps.artifactManager.getArtifactDir(feature);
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
    async runCommand(command, cwd) {
        const proc = (0, node_child_process_1.spawnSync)('sh', ['-lc', command], {
            cwd,
            encoding: 'utf-8',
            timeout: 120_000,
        });
        const exitCode = proc.status ?? (proc.error ? 1 : 0);
        const output = [
            `$ ${command}`,
            `Exit code: ${exitCode}`,
            proc.stdout?.trim() ? `stdout:\n${proc.stdout.trim()}` : '',
            proc.stderr?.trim() ? `stderr:\n${proc.stderr.trim()}` : '',
            proc.error ? `error: ${proc.error.message}` : '',
        ].filter(Boolean).join('\n');
        return {
            command,
            result: exitCode === 0 ? 'pass' : 'fail',
            output,
        };
    }
    async handleDiscuss(args, streamer, _context, _token) {
        const { feature, rest } = this.parseFeatureArgs(args);
        if (!feature) {
            streamer.error('Usage: /discuss <feature-slug> [title]');
            return;
        }
        if (!this.isValidFeatureSlug(feature)) {
            streamer.error('Invalid feature slug. Use only letters, numbers, ".", "_" or "-".');
            return;
        }
        if (!await this.transitionPhase('discuss', feature, streamer))
            return;
        const title = rest.trim() || `Feature: ${feature}`;
        const epicId = await this.ensureEpic(feature, title);
        await this.memory('phase-set', { feature, phase: 'discuss' });
        const contextArtifact = {
            schemaVersion: 2,
            feature,
            title,
            discussedAt: new Date().toISOString(),
            memoryEpicId: epicId,
            status: 'discussed',
            decisions: [],
            requirements: [],
            constraints: [],
            outOfScope: [],
        };
        const writeResult = await this.deps.artifactManager.write(feature, 'CONTEXT', contextArtifact);
        if (!writeResult.ok) {
            streamer.error(`Failed to write CONTEXT artifact: ${writeResult.errors?.join('; ')}`);
            return;
        }
        streamer.heading(`Discussing: ${feature}`);
        streamer.markdown(`Epic created/loaded: \`${epicId}\`\n\n`);
        streamer.artifact('CONTEXT', 'Created CONTEXT.json with epic linkage');
        streamer.progress('Discussion context initialized');
    }
    async handlePlan(args, streamer, _context, _token) {
        const parts = args.trim().split(/\s+/).filter(Boolean);
        const feature = parts[0] || this.deps.stateMachine.getFeature();
        const planNumber = this.parsePlanNumber(parts[1]);
        if (!feature || !this.isValidFeatureSlug(feature)) {
            streamer.error('Usage: /plan <feature-slug> [plan-number]');
            return;
        }
        if (planNumber === null) {
            streamer.error('Invalid plan number. Use an integer between 1 and 99.');
            return;
        }
        const context = await this.deps.artifactManager.read(feature, 'CONTEXT');
        if (!context) {
            streamer.error(`Missing CONTEXT artifact for ${feature}. Run /discuss first.`);
            return;
        }
        if (!await this.transitionPhase('plan', feature, streamer))
            return;
        const existingPlan = await this.deps.artifactManager.read(feature, 'PLAN', planNumber);
        let planArtifact;
        let createdTasks = 0;
        let wrotePlan = false;
        if (existingPlan) {
            const ensured = await this.ensurePlanTaskMemoryLinks(feature, planNumber, context.memoryEpicId, existingPlan);
            planArtifact = ensured.plan;
            createdTasks = ensured.created;
            if (createdTasks > 0) {
                const rewrite = await this.deps.artifactManager.write(feature, 'PLAN', planArtifact, planNumber);
                if (!rewrite.ok) {
                    streamer.error(`Failed to update PLAN artifact: ${rewrite.errors?.join('; ')}`);
                    return;
                }
                wrotePlan = true;
            }
        }
        else {
            planArtifact = await this.generatePlanArtifact(feature, planNumber, context.memoryEpicId);
            const writeResult = await this.deps.artifactManager.write(feature, 'PLAN', planArtifact, planNumber);
            if (!writeResult.ok) {
                streamer.error(`Failed to write PLAN artifact: ${writeResult.errors?.join('; ')}`);
                return;
            }
            wrotePlan = true;
            createdTasks = planArtifact.tasks.length;
        }
        await this.memory('phase-set', { feature, phase: 'plan' });
        await this.deps.artifactManager.write(feature, 'CONTEXT', { ...context, status: 'planned' });
        streamer.heading(`Planning: ${feature}`);
        streamer.markdown(`Plan ${String(planNumber).padStart(2, '0')} ready with ${planArtifact.tasks.length} task(s). `
            + `Memory tasks created this run: ${createdTasks}. `
            + `${wrotePlan ? 'Artifact written.' : 'Existing artifact reused.'}\n\n`);
        for (const task of planArtifact.tasks) {
            streamer.markdown(`- ${task.memoryId}: ${task.name}\n`);
        }
        streamer.artifact('PLAN', `Wrote ${String(planNumber).padStart(2, '0')}-PLAN.json`);
        streamer.progress('Plan generated and memory tasks created');
    }
    async handleImplement(args, streamer, _context, _token) {
        const parts = args.trim().split(/\s+/).filter(Boolean);
        const feature = parts[0] || this.deps.stateMachine.getFeature();
        const planNumber = this.parsePlanNumber(parts[1]);
        if (!feature || !this.isValidFeatureSlug(feature)) {
            streamer.error('Usage: /implement <feature-slug> [plan-number]');
            return;
        }
        if (planNumber === null) {
            streamer.error('Invalid plan number. Use an integer between 1 and 99.');
            return;
        }
        const plan = await this.deps.artifactManager.read(feature, 'PLAN', planNumber);
        if (!plan) {
            streamer.error(`Missing PLAN artifact for ${feature} plan ${planNumber}. Run /plan first.`);
            return;
        }
        if (!await this.transitionPhase('implement', feature, streamer, { guardPlanNumber: planNumber }))
            return;
        const taskResults = [];
        for (const task of plan.tasks) {
            await this.memory('claim', { id: task.memoryId, actor: 'implementer' });
            await this.memory('report-done', { id: task.memoryId, actor: 'implementer' });
            taskResults.push({
                taskId: task.memoryId,
                title: task.name,
                state: 'done',
                attempt: 1,
                actor: 'implementer',
                worktree: null,
            });
        }
        const runId = `run-${Date.now().toString(36)}`;
        const summary = {
            schemaVersion: 2,
            feature,
            planNumber,
            runId,
            generatedAt: new Date().toISOString(),
            status: 'completed',
            tasks: taskResults,
        };
        const writeResult = await this.deps.artifactManager.write(feature, 'SUMMARY', summary, planNumber);
        if (!writeResult.ok) {
            streamer.error(`Failed to write SUMMARY artifact: ${writeResult.errors?.join('; ')}`);
            return;
        }
        await this.memory('phase-set', { feature, phase: 'implement' });
        streamer.heading(`Implementing: ${feature}`);
        streamer.markdown(`Executed lifecycle for ${taskResults.length} task(s): claim -> report-done.\n\n`);
        streamer.artifact('SUMMARY', `Wrote ${String(planNumber).padStart(2, '0')}-SUMMARY.json`);
        streamer.progress('Implementation lifecycle completed');
    }
    async handleVerify(args, streamer, _context, _token) {
        const parts = args.trim().split(/\s+/).filter(Boolean);
        const currentFeature = this.deps.stateMachine.getFeature();
        let targetFeature = currentFeature;
        let planToken;
        if (parts.length > 0) {
            if (this.isValidFeatureSlug(parts[0])) {
                targetFeature = parts[0];
                planToken = parts[1];
            }
            else if (/^\d+$/.test(parts[0]) && currentFeature) {
                planToken = parts[0];
            }
            else {
                streamer.error('Usage: /verify <feature-slug> [plan-number]');
                return;
            }
        }
        if (!targetFeature || !this.isValidFeatureSlug(targetFeature)) {
            streamer.error('Usage: /verify <feature-slug> [plan-number]');
            return;
        }
        let planNumber;
        if (planToken) {
            const parsed = this.parsePlanNumber(planToken);
            if (parsed === null) {
                streamer.error('Invalid plan number. Use an integer between 1 and 99.');
                return;
            }
            planNumber = parsed;
        }
        else {
            planNumber = await this.detectLatestPlanNumber(targetFeature) ?? 1;
        }
        if (!await this.transitionPhase('verify', targetFeature, streamer, { guardPlanNumber: planNumber }))
            return;
        const workspaceRoot = this.getWorkspaceRoot();
        const plan = await this.deps.artifactManager.read(targetFeature, 'PLAN', planNumber);
        const commands = new Set();
        if (plan) {
            for (const task of plan.tasks) {
                for (const cmd of task.verify) {
                    commands.add(cmd);
                }
            }
        }
        if (commands.size === 0) {
            commands.add('npm test --silent');
        }
        const evidence = [];
        for (const cmd of commands) {
            const result = await this.runCommand(cmd, workspaceRoot);
            evidence.push({
                command: result.command,
                result: result.result,
                output: result.output,
            });
        }
        const pass = evidence.every((entry) => entry.result === 'pass');
        const verifyArtifact = {
            schemaVersion: 2,
            feature: targetFeature,
            generatedAt: new Date().toISOString(),
            result: pass ? 'pass' : 'fail',
            evidence,
        };
        const writeResult = await this.deps.artifactManager.write(targetFeature, 'VERIFY', verifyArtifact);
        if (!writeResult.ok) {
            streamer.error(`Failed to write VERIFY artifact: ${writeResult.errors?.join('; ')}`);
            return;
        }
        await this.memory('phase-set', { feature: targetFeature, phase: 'verify' });
        streamer.heading(`Verifying: ${targetFeature}`);
        streamer.markdown(`Plan ${String(planNumber).padStart(2, '0')} — executed ${evidence.length} verify command(s). Result: **${verifyArtifact.result.toUpperCase()}**\n\n`);
        streamer.artifact('VERIFY', 'Wrote VERIFICATION.json with command evidence');
        streamer.progress('Verification completed');
    }
    async handleReview(_args, streamer, _context, _token) {
        const feature = this.deps.stateMachine.getFeature();
        if (!feature) {
            streamer.error('No active feature. Run /verify first.');
            return;
        }
        if (!await this.transitionPhase('review', feature, streamer))
            return;
        const verify = await this.deps.artifactManager.read(feature, 'VERIFY');
        if (!verify) {
            streamer.error('Missing VERIFY artifact. Run /verify first.');
            return;
        }
        const passed = verify.result === 'pass';
        const review = {
            schemaVersion: 2,
            feature,
            generatedAt: new Date().toISOString(),
            stage1: {
                status: passed ? 'pass' : 'fail',
                findings: passed
                    ? []
                    : [{ file: 'N/A', severity: 'error', message: 'Verification failed; fix failing checks before ship.' }],
            },
            stage2: {
                status: passed ? 'pass' : 'fail',
                score: passed ? 12 : 4,
                findings: [],
            },
            decision: passed ? 'pass' : 'fail',
            blockingReasons: passed ? [] : ['Verification checks failed'],
        };
        const writeResult = await this.deps.artifactManager.write(feature, 'REVIEW', review);
        if (!writeResult.ok) {
            streamer.error(`Failed to write REVIEW artifact: ${writeResult.errors?.join('; ')}`);
            return;
        }
        await this.memory('phase-set', { feature, phase: 'review' });
        streamer.heading(`Reviewing: ${feature}`);
        streamer.markdown(`Review decision: **${review.decision.toUpperCase()}**\n\n`);
        streamer.artifact('REVIEW', 'Wrote REVIEW.json');
        streamer.progress('Review completed');
    }
    async handleShip(_args, streamer, _context, _token) {
        const feature = this.deps.stateMachine.getFeature();
        if (!feature) {
            streamer.error('No active feature. Run /review first.');
            return;
        }
        if (!await this.transitionPhase('ship', feature, streamer))
            return;
        const syncResult = await this.memory('sync', {});
        await this.memory('phase-set', { feature, phase: 'ship' });
        const context = await this.deps.artifactManager.read(feature, 'CONTEXT');
        if (context) {
            await this.deps.artifactManager.write(feature, 'CONTEXT', {
                ...context,
                status: 'shipped',
            });
        }
        streamer.heading(`Shipping: ${feature}`);
        streamer.markdown('Memory export/sync executed and feature phase advanced to ship.\n\n');
        streamer.code('json', JSON.stringify(syncResult, null, 2));
        streamer.progress('Ship flow completed');
        await this.deps.stateMachine.transition('idle');
    }
    async handleQuick(args, streamer, _context, _token) {
        const title = args.trim();
        if (!title) {
            streamer.error('Usage: /quick <task description>');
            return;
        }
        const feature = `quick-${Date.now().toString(36)}`;
        if (!await this.transitionPhase('implement', feature, streamer))
            return;
        const issue = await this.memory('create', {
            title,
            type: 'quick',
            feature,
            phase: 'implement',
            labels: ['quick'],
        });
        await this.memory('claim', { id: issue.id, actor: 'implementer' });
        await this.memory('report-done', { id: issue.id, actor: 'implementer' });
        await this.memory('close', { id: issue.id, reason: 'completed', actor: 'leader' });
        streamer.heading('Quick Task Executed');
        streamer.markdown(`Created and completed quick issue \`${issue.id}\`.\n\n`);
        streamer.progress('Quick lifecycle complete');
    }
    async handleTeam(args, streamer, _context, _token) {
        const parts = args.trim().split(/\s+/).filter(Boolean);
        const subcommand = parts[0];
        const feature = parts[1] || this.deps.stateMachine.getFeature();
        const planNumber = this.parsePlanNumber(parts[2]);
        if (subcommand !== 'implement' || !feature) {
            streamer.error('Usage: /team implement <feature-slug> [plan-number]');
            return;
        }
        if (!this.isValidFeatureSlug(feature)) {
            streamer.error('Invalid feature slug. Use only letters, numbers, ".", "_" or "-".');
            return;
        }
        if (planNumber === null) {
            streamer.error('Invalid plan number. Use an integer between 1 and 99.');
            return;
        }
        const plan = await this.deps.artifactManager.read(feature, 'PLAN', planNumber);
        if (!plan) {
            streamer.error(`Missing PLAN artifact for ${feature}.`);
            return;
        }
        if (!await this.transitionPhase('implement', feature, streamer))
            return;
        const runId = `team-${Date.now().toString(36)}`;
        const workspaceRoot = this.getWorkspaceRoot();
        const tasks = plan.tasks.map((task, index) => ({
            issueId: task.memoryId,
            branch: `team/${feature}/${task.memoryId}`,
            worktreePath: `${workspaceRoot}/.cnogo/worktrees/${runId}/${task.memoryId}`,
            mergeOrder: index,
        }));
        const setup = await this.memory('session-setup', {
            runId,
            feature,
            baseBranch: 'HEAD',
            targetBranch: 'HEAD',
            tasks,
        });
        const merge = await this.memory('session-merge', { runId });
        const status = await this.memory('session-status', { runId });
        streamer.heading(`Team Implementation: ${feature}`);
        streamer.markdown(`Run ID: \`${runId}\`\n\n`);
        streamer.code('json', JSON.stringify({ setup, merge, status }, null, 2));
        streamer.progress('Team session orchestration executed');
    }
    async handleSpawn(args, streamer, _context, _token) {
        const parts = args.trim().split(/\s+/).filter(Boolean);
        const specialization = parts[0];
        const task = parts.slice(1).join(' ');
        if (!specialization || !task) {
            streamer.error('Usage: /spawn <specialization> <task description>');
            return;
        }
        const selected = this.deps.handoffManager.selectAgent(specialization === 'debug' ? 'debug'
            : specialization === 'review' ? 'review'
                : specialization === 'plan' ? 'plan'
                    : specialization === 'resolve' ? 'resolve'
                        : 'implement');
        const handoffId = this.deps.handoffManager.recordHandoff('meridian-orchestrator', selected, task, { specialization });
        streamer.heading(`Spawned: ${selected}`);
        streamer.markdown(`Recorded handoff \`${handoffId}\` for task: ${task}\n`);
        streamer.progress('Specialist handoff recorded');
    }
    async handleStatus(_args, streamer, _context, _token) {
        const phase = this.deps.stateMachine.getPhase();
        const feature = this.deps.stateMachine.getFeature();
        const stats = await this.memory('stats', feature ? { feature } : {});
        const prime = await this.memory('prime', feature ? { feature, limit: 5 } : { limit: 5 }, false);
        streamer.heading('Workflow Status');
        streamer.markdown(`**Phase:** ${phase}\n`);
        streamer.markdown(`**Feature:** ${feature ?? 'none'}\n\n`);
        streamer.code('json', JSON.stringify(stats, null, 2));
        streamer.markdown('\n');
        streamer.markdown(typeof prime === 'string' ? prime : JSON.stringify(prime, null, 2));
        const suggestion = this.deps.stateMachine.getSuggestedNextCommand();
        if (suggestion) {
            streamer.markdown(`\n**Suggested next:** \`${suggestion}\`\n`);
        }
    }
    async handleResume(_args, streamer, _context, _token) {
        const feature = this.deps.stateMachine.getFeature();
        const checkpoint = await this.memory('checkpoint', feature ? { feature } : {});
        const reconciled = await this.memory('session-reconcile', {});
        streamer.heading('Workflow Resume');
        streamer.markdown('Reconciled session state and loaded checkpoint from memory backend.\n\n');
        streamer.code('json', JSON.stringify({ checkpoint, reconciled }, null, 2));
        streamer.progress('Resume data loaded');
    }
    async handleSync(_args, streamer, _context, _token) {
        const synced = await this.memory('sync', {});
        streamer.heading('Memory Sync');
        streamer.markdown('Exported memory data and staged `.cnogo/issues.jsonl`.\n\n');
        streamer.code('json', JSON.stringify(synced, null, 2));
        streamer.progress('Sync completed');
    }
    async handleDebug(args, streamer, _context, _token) {
        const summary = args.trim();
        if (!summary) {
            streamer.error('Usage: /debug <error description or file:line>');
            return;
        }
        const feature = this.deps.stateMachine.getFeature() ?? `debug-${Date.now().toString(36)}`;
        const issue = await this.memory('create', {
            title: `Debug: ${summary}`,
            description: summary,
            type: 'bug',
            feature,
            phase: 'implement',
            labels: ['debug'],
        });
        streamer.heading('Debug Investigation');
        streamer.markdown(`Created bug issue \`${issue.id}\` for investigation.\n`);
        streamer.progress('Debugger task registered in memory');
    }
    async handleInit(_args, streamer, _context, _token) {
        const workspaceRoot = this.getWorkspaceRoot();
        const init = await this.memory('init', {});
        const featureDir = vscode.Uri.file(`${workspaceRoot}/docs/planning/work/features`);
        const quickDir = vscode.Uri.file(`${workspaceRoot}/docs/planning/work/quick`);
        const researchDir = vscode.Uri.file(`${workspaceRoot}/docs/planning/work/research`);
        await vscode.workspace.fs.createDirectory(featureDir);
        await vscode.workspace.fs.createDirectory(quickDir);
        await vscode.workspace.fs.createDirectory(researchDir);
        streamer.heading('Workspace Initialization');
        streamer.markdown('Initialized memory backend and workflow directories.\n\n');
        streamer.code('json', JSON.stringify(init, null, 2));
        streamer.progress('Initialization complete');
    }
    async handleResearch(args, streamer, _context, _token) {
        const topic = args.trim();
        if (!topic) {
            streamer.error('Usage: /research <topic>');
            return;
        }
        const workspaceRoot = this.getWorkspaceRoot();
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
    async handleDoctor(_args, streamer, _context, _token) {
        const workspaceRoot = this.getWorkspaceRoot();
        const checks = [];
        const memoryHealth = this.deps.memoryService.health();
        checks.push({
            name: 'Memory backend',
            ok: memoryHealth.ok === true,
            detail: memoryHealth.ok === true
                ? `db=${String(memoryHealth.dbPath ?? '')} schema=${String(memoryHealth.schemaVersion ?? '')} integrity=${String(memoryHealth.integrity ?? '')}`
                : String(memoryHealth.error ?? 'unhealthy'),
        });
        const workflowPath = vscode.Uri.file(`${workspaceRoot}/docs/planning/WORKFLOW.json`);
        let workflowOk = false;
        try {
            await vscode.workspace.fs.stat(workflowPath);
            workflowOk = true;
        }
        catch {
            workflowOk = false;
        }
        checks.push({
            name: 'WORKFLOW.json',
            ok: workflowOk,
            detail: workflowOk ? 'present' : 'missing',
        });
        const gitStatus = (0, node_child_process_1.spawnSync)('git', ['status', '--porcelain'], { cwd: workspaceRoot, encoding: 'utf-8' });
        checks.push({
            name: 'Git status',
            ok: (gitStatus.status ?? 1) === 0,
            detail: (gitStatus.status ?? 1) === 0
                ? (gitStatus.stdout.trim() ? 'dirty working tree' : 'clean working tree')
                : (gitStatus.stderr.trim() || 'git unavailable'),
        });
        const schemaChecks = this.validateArtifactSchemas();
        checks.push({
            name: 'Artifact schemas',
            ok: schemaChecks.ok,
            detail: schemaChecks.detail,
        });
        streamer.heading('Health Check');
        for (const check of checks) {
            streamer.markdown(`- [${check.ok ? 'x' : ' '}] ${check.name}: ${check.detail}\n`);
        }
        streamer.progress('Health checks completed');
    }
    validateArtifactSchemas() {
        try {
            const validator = new artifactValidator_js_1.ArtifactValidator();
            const types = ['CONTEXT', 'PLAN', 'SUMMARY', 'VERIFY', 'REVIEW', 'WORKFLOW'];
            const missing = types.filter((type) => {
                const result = validator.validate(type, {});
                return (result.errors ?? []).some((error) => error.startsWith('Unknown artifact type:'));
            });
            if (missing.length > 0) {
                return {
                    ok: false,
                    detail: `missing schema validators: ${missing.join(', ')}`,
                };
            }
            return {
                ok: true,
                detail: `loaded ${types.length} schema definitions`,
            };
        }
        catch (error) {
            return {
                ok: false,
                detail: `schema load error: ${error.message}`,
            };
        }
    }
}
exports.CommandRouter = CommandRouter;
//# sourceMappingURL=commandRouter.js.map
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
exports.handleDoctor = handleDoctor;
const vscode = __importStar(require("vscode"));
const node_child_process_1 = require("node:child_process");
const node_util_1 = require("node:util");
const artifactValidator_js_1 = require("../../artifacts/artifactValidator.js");
const execFileAsync = (0, node_util_1.promisify)(node_child_process_1.execFile);
const phase_js_1 = require("../utils/phase.js");
async function handleDoctor(deps, _args, streamer, _context, _token) {
    const workspaceRoot = (0, phase_js_1.getWorkspaceRoot)();
    const checks = [];
    const memoryHealth = deps.memoryService.health();
    checks.push({
        name: 'Memory backend',
        ok: memoryHealth.ok === true,
        detail: memoryHealth.ok === true
            ? `db=${String(memoryHealth.dbPath ?? '')} schema=${String(memoryHealth.schemaVersion ?? '')} integrity=${String(memoryHealth.integrity ?? '')}`
            : String(memoryHealth.error ?? 'unhealthy'),
    });
    const checkpointLatest = await deps.memoryService.execute({
        command: 'checkpoint-latest',
        args: {},
        json: true,
    });
    if (!checkpointLatest.ok) {
        checks.push({
            name: 'Recovery checkpoint',
            ok: false,
            detail: (checkpointLatest.error ?? checkpointLatest.stderr) || 'unavailable',
        });
    }
    else {
        const checkpoint = (checkpointLatest.data ?? null);
        if (!checkpoint) {
            checks.push({
                name: 'Recovery checkpoint',
                ok: true,
                detail: 'no checkpoints recorded yet',
            });
        }
        else {
            const createdAt = checkpoint.createdAt ? new Date(checkpoint.createdAt).getTime() : NaN;
            const ageMinutes = Number.isFinite(createdAt)
                ? Math.max(0, Math.floor((Date.now() - createdAt) / 60_000))
                : null;
            checks.push({
                name: 'Recovery checkpoint',
                ok: true,
                detail: [
                    `id=${String(checkpoint.id ?? '')}`,
                    `step=${String(checkpoint.step ?? '')}`,
                    `feature=${String(checkpoint.feature ?? '')}`,
                    ageMinutes === null ? 'age=unknown' : `age=${ageMinutes}m`,
                ].join(' '),
            });
        }
    }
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
    try {
        const { stdout: gitStdout } = await execFileAsync('git', ['status', '--porcelain'], { cwd: workspaceRoot });
        checks.push({
            name: 'Git status',
            ok: true,
            detail: gitStdout.trim() ? 'dirty working tree' : 'clean working tree',
        });
    }
    catch (gitErr) {
        checks.push({
            name: 'Git status',
            ok: false,
            detail: gitErr instanceof Error ? gitErr.message : 'git unavailable',
        });
    }
    const schemaChecks = validateArtifactSchemas();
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
function validateArtifactSchemas() {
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
//# sourceMappingURL=doctorHandler.js.map
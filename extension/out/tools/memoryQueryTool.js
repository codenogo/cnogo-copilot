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
exports.MemoryQueryTool = void 0;
const vscode = __importStar(require("vscode"));
class MemoryQueryTool {
    name = 'cnogo_memoryQuery';
    memoryService;
    constructor(memoryService) {
        this.memoryService = memoryService;
    }
    async invoke(options, _token) {
        const args = {
            id: options.input.id,
            feature: options.input.feature,
            status: options.input.status,
            type: options.input.type,
            limit: options.input.limit,
        };
        const result = await this.memoryService.execute({
            command: options.input.query,
            args,
        });
        if (!result.ok) {
            const errorText = result.error ?? (result.stderr.trim() || 'Unknown memory query error');
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(`Memory query error: ${errorText}`),
            ]);
        }
        return new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart(result.stdout),
        ]);
    }
    async prepareInvocation(options, _token) {
        return {
            invocationMessage: `Memory: ${options.input.query}`,
        };
    }
}
exports.MemoryQueryTool = MemoryQueryTool;
//# sourceMappingURL=memoryQueryTool.js.map
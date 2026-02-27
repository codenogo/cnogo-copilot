"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isDangerous = isDangerous;
const DANGEROUS_PATTERNS = [
    { pattern: /\brm\s+(-rf?|--recursive)\s+\/(?!\w)/i, reason: 'Recursive delete at root' },
    { pattern: /\bsudo\b/i, reason: 'Sudo command' },
    { pattern: /\bchmod\s+777\b/i, reason: 'Insecure permissions' },
    { pattern: /\bgit\s+push\s+.*--force\b/i, reason: 'Force push' },
    { pattern: /\bgit\s+reset\s+--hard\b/i, reason: 'Hard reset' },
    { pattern: /\b(?:mkfs|format)\b|\bdd\s+if=/i, reason: 'Destructive disk operation' },
    { pattern: /\bcurl\b.*\|\s*(sh|bash)\b/i, reason: 'Pipe to shell' },
    { pattern: /\beval\b/i, reason: 'Eval execution' },
    { pattern: /\bbase64\b.*\|\s*(sh|bash)\b/i, reason: 'Encoded pipe to shell' },
    { pattern: /\bwget\b.*\|\s*(sh|bash)\b/i, reason: 'Wget pipe to shell' },
    { pattern: /\benv\b.*\|\s*curl\b/i, reason: 'Environment variable exfiltration' },
    { pattern: /\bnohup\b/i, reason: 'Background process spawning' },
    { pattern: /\bexec\s+(\d+|<|>)/i, reason: 'File descriptor exec' },
    { pattern: /\$\([^)]*\bsh\b[^)]*\)|\$\([^)]*\bbash\b[^)]*\)/i, reason: 'Shell command substitution' },
    { pattern: /<\(|>\(/i, reason: 'Process substitution' },
];
function isDangerous(command) {
    for (const { pattern, reason } of DANGEROUS_PATTERNS) {
        if (pattern.test(command))
            return reason;
    }
    return null;
}
//# sourceMappingURL=dangerousCommandCheck.js.map
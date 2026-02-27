"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseFeatureArgs = parseFeatureArgs;
exports.isValidFeatureSlug = isValidFeatureSlug;
exports.parsePlanNumber = parsePlanNumber;
function parseFeatureArgs(args) {
    const parts = args.trim().split(/\s+/).filter(Boolean);
    return { feature: parts[0] ?? '', rest: parts.slice(1).join(' ') };
}
function isValidFeatureSlug(feature) {
    if (!feature)
        return false;
    if (feature.includes('/') || feature.includes('\\') || feature.includes('..'))
        return false;
    return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(feature);
}
function parsePlanNumber(raw) {
    if (!raw)
        return 1;
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 99) {
        return null;
    }
    return parsed;
}
//# sourceMappingURL=arguments.js.map
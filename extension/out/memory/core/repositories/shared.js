"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.nowIso = nowIso;
exports.parseJson = parseJson;
exports.stringifyJson = stringifyJson;
function nowIso() {
    return new Date().toISOString();
}
function parseJson(raw, fallback) {
    if (!raw)
        return fallback;
    try {
        return JSON.parse(raw);
    }
    catch {
        return fallback;
    }
}
function stringifyJson(data) {
    try {
        return JSON.stringify(data ?? {});
    }
    catch {
        return '{}';
    }
}
//# sourceMappingURL=shared.js.map
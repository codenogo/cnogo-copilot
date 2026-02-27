import type { ContextArtifact, Decision } from '../../types/index.js';

const JSON_CODE_BLOCK = /```json\s*([\s\S]*?)```/gi;
const ANY_CODE_BLOCK = /```\s*([\s\S]*?)```/gi;

function tryParseJson(candidate: string): unknown | null {
  const trimmed = candidate.trim();
  if (!trimmed) return null;

  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

function toStringValue(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toStringList(value: unknown, maxItems: number): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];

  for (const item of value) {
    const parsed = toStringValue(item);
    if (!parsed) continue;
    if (result.includes(parsed)) continue;
    result.push(parsed);
    if (result.length >= maxItems) break;
  }

  return result;
}

function toDecisions(value: unknown): Decision[] {
  if (!Array.isArray(value)) return [];
  const decisions: Decision[] = [];

  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const question = toStringValue((entry as Record<string, unknown>).question);
    const answer = toStringValue((entry as Record<string, unknown>).answer);
    const rationale = toStringValue((entry as Record<string, unknown>).rationale);
    if (!question || !answer || !rationale) continue;

    decisions.push({ question, answer, rationale });
    if (decisions.length >= 12) break;
  }

  return decisions;
}

export function extractJsonPayload(text: string): unknown | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const candidates: string[] = [];
  for (const match of trimmed.matchAll(JSON_CODE_BLOCK)) {
    if (match[1]) candidates.push(match[1]);
  }
  for (const match of trimmed.matchAll(ANY_CODE_BLOCK)) {
    if (match[1]) candidates.push(match[1]);
  }
  candidates.push(trimmed);

  const objectStart = trimmed.indexOf('{');
  const objectEnd = trimmed.lastIndexOf('}');
  if (objectStart >= 0 && objectEnd > objectStart) {
    candidates.push(trimmed.slice(objectStart, objectEnd + 1));
  }

  const tried = new Set<string>();
  for (const candidate of candidates) {
    const normalized = candidate.trim();
    if (!normalized || tried.has(normalized)) continue;
    tried.add(normalized);
    const parsed = tryParseJson(normalized);
    if (parsed !== null) return parsed;
  }

  return null;
}

export function parseDiscussDraft(text: string): Pick<ContextArtifact, 'decisions' | 'requirements' | 'constraints' | 'outOfScope'> {
  const parsed = extractJsonPayload(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      decisions: [],
      requirements: [],
      constraints: [],
      outOfScope: [],
    };
  }

  const object = parsed as Record<string, unknown>;
  return {
    decisions: toDecisions(object.decisions),
    requirements: toStringList(object.requirements, 20),
    constraints: toStringList(object.constraints, 20),
    outOfScope: toStringList(object.outOfScope, 20),
  };
}

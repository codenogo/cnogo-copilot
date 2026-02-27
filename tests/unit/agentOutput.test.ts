import { describe, expect, it } from 'vitest';
import { extractJsonPayload, parseDiscussDraft } from '../../extension/src/participant/utils/agentOutput.js';

describe('agentOutput utilities', () => {
  it('extracts JSON payload from fenced code blocks', () => {
    const input = [
      'Planner response:',
      '```json',
      '{"requirements":["A"],"constraints":["B"],"outOfScope":[],"decisions":[]}',
      '```',
    ].join('\n');

    const payload = extractJsonPayload(input) as Record<string, unknown>;
    expect(payload.requirements).toEqual(['A']);
    expect(payload.constraints).toEqual(['B']);
  });

  it('falls back to object extraction from mixed prose', () => {
    const input = 'Use this: {"tasks":[{"name":"Task","action":"Do it","verify":["npm test --silent"]}]} thanks';
    const payload = extractJsonPayload(input) as Record<string, unknown>;

    expect(Array.isArray(payload.tasks)).toBe(true);
  });

  it('normalizes discuss draft and filters invalid decision entries', () => {
    const input = JSON.stringify({
      decisions: [
        { question: 'q1', answer: 'a1', rationale: 'r1' },
        { question: 'q2', answer: '', rationale: 'r2' },
      ],
      requirements: ['req-1', ' ', 'req-2'],
      constraints: ['c-1'],
      outOfScope: ['x-1'],
    });

    const draft = parseDiscussDraft(input);
    expect(draft.decisions).toEqual([
      { question: 'q1', answer: 'a1', rationale: 'r1' },
    ]);
    expect(draft.requirements).toEqual(['req-1', 'req-2']);
    expect(draft.constraints).toEqual(['c-1']);
    expect(draft.outOfScope).toEqual(['x-1']);
  });

  it('returns empty discuss draft on malformed payload', () => {
    const draft = parseDiscussDraft('not json');
    expect(draft).toEqual({
      decisions: [],
      requirements: [],
      constraints: [],
      outOfScope: [],
    });
  });
});

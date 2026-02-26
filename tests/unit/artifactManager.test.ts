import { describe, it, expect } from 'vitest';

// ─── Feature slug validation (from ArtifactManager.assertValidFeatureSlug) ───

const FEATURE_SLUG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function assertValidFeatureSlug(feature: string): void {
  if (
    !FEATURE_SLUG_PATTERN.test(feature) ||
    feature.includes('..') ||
    feature.includes('/') ||
    feature.includes('\\')
  ) {
    throw new Error(`Invalid feature slug: "${feature}"`);
  }
}

// ─── Inline schema validator (mirrors ArtifactValidator logic, no vscode/ajv) ──

type ArtifactType = 'CONTEXT' | 'VERIFY';

const REQUIRED_FIELDS: Record<ArtifactType, string[]> = {
  CONTEXT: ['schemaVersion', 'feature', 'title', 'discussedAt', 'memoryEpicId', 'status'],
  VERIFY: ['schemaVersion', 'feature', 'generatedAt', 'result', 'evidence'],
};

function validateArtifact(type: ArtifactType, data: unknown): { valid: boolean; errors?: string[] } {
  if (typeof data !== 'object' || data === null) {
    return { valid: false, errors: ['/: must be object'] };
  }
  const obj = data as Record<string, unknown>;
  const required = REQUIRED_FIELDS[type];
  const missing = required.filter((f) => !(f in obj));
  const errors: string[] = [];

  if (missing.length > 0) {
    errors.push(`/: missing required fields: ${missing.join(', ')}`);
  }

  if (obj.schemaVersion !== 2) {
    errors.push(`/schemaVersion: must be 2, got ${String(obj.schemaVersion)}`);
  }

  if (type === 'VERIFY') {
    const evidence = obj.evidence;
    if (!Array.isArray(evidence) || evidence.length === 0) {
      errors.push('/evidence: must be array with at least 1 item');
    }
  }

  return errors.length === 0 ? { valid: true } : { valid: false, errors };
}

function validateJson(
  type: ArtifactType,
  json: string,
): { valid: boolean; errors?: string[]; data?: unknown } {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch (e) {
    return { valid: false, errors: [`Invalid JSON: ${(e as Error).message}`] };
  }
  const result = validateArtifact(type, data);
  return { ...result, data: result.valid ? data : undefined };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('ArtifactManager — path traversal rejection', () => {
  const invalidSlugs = [
    '../etc/passwd',
    '../../root',
    'some/path',
    'some\\path',
    '.hidden',
    '',
    'a..b',
  ];

  for (const slug of invalidSlugs) {
    it(`rejects invalid slug: "${slug}"`, () => {
      expect(() => assertValidFeatureSlug(slug)).toThrow('Invalid feature slug');
    });
  }

  const validSlugs = [
    'auth-flow',
    'my-feature',
    'feature123',
    'feature.v2',
    'A',
    'A1',
    'feature_name',
  ];

  for (const slug of validSlugs) {
    it(`accepts valid slug: "${slug}"`, () => {
      expect(() => assertValidFeatureSlug(slug)).not.toThrow();
    });
  }
});

describe('ArtifactManager — schema validation on write', () => {
  it('validates a well-formed CONTEXT artifact', () => {
    const artifact = {
      schemaVersion: 2,
      feature: 'auth-flow',
      title: 'Auth Flow Context',
      discussedAt: '2024-01-01T00:00:00Z',
      memoryEpicId: 'cn-abc123',
      status: 'discussed',
      decisions: [],
      requirements: [],
      constraints: [],
      outOfScope: [],
    };
    const result = validateArtifact('CONTEXT', artifact);
    expect(result.valid).toBe(true);
    expect(result.errors).toBeUndefined();
  });

  it('rejects CONTEXT artifact with missing required fields', () => {
    const artifact = {
      schemaVersion: 2,
      feature: 'auth-flow',
      // missing title, discussedAt, memoryEpicId, status
    };
    const result = validateArtifact('CONTEXT', artifact);
    expect(result.valid).toBe(false);
    expect(result.errors).toBeDefined();
    expect((result.errors as string[]).length).toBeGreaterThan(0);
  });

  it('rejects CONTEXT artifact with wrong schemaVersion', () => {
    const artifact = {
      schemaVersion: 1,
      feature: 'auth-flow',
      title: 'Title',
      discussedAt: '2024-01-01T00:00:00Z',
      memoryEpicId: 'cn-abc123',
      status: 'discussed',
    };
    const result = validateArtifact('CONTEXT', artifact);
    expect(result.valid).toBe(false);
    expect((result.errors as string[]).some((e) => e.includes('schemaVersion'))).toBe(true);
  });

  it('validates a well-formed VERIFY artifact', () => {
    const artifact = {
      schemaVersion: 2,
      feature: 'auth-flow',
      generatedAt: '2024-01-01T00:00:00Z',
      result: 'pass',
      evidence: [{ command: 'npm test', result: 'pass', output: 'All tests passed' }],
    };
    const result = validateArtifact('VERIFY', artifact);
    expect(result.valid).toBe(true);
  });

  it('rejects VERIFY artifact with empty evidence array', () => {
    const artifact = {
      schemaVersion: 2,
      feature: 'auth-flow',
      generatedAt: '2024-01-01T00:00:00Z',
      result: 'pass',
      evidence: [], // minItems: 1
    };
    const result = validateArtifact('VERIFY', artifact);
    expect(result.valid).toBe(false);
    expect((result.errors as string[]).some((e) => e.includes('evidence'))).toBe(true);
  });
});

describe('ArtifactManager — invalid JSON handling', () => {
  it('validateJson returns error for invalid JSON string', () => {
    const result = validateJson('CONTEXT', '{not valid json}');
    expect(result.valid).toBe(false);
    expect(result.errors).toBeDefined();
    expect((result.errors as string[])[0]).toMatch(/Invalid JSON/);
  });

  it('validateJson returns error for well-formed JSON failing schema', () => {
    const result = validateJson('CONTEXT', '{"schemaVersion": 99}');
    expect(result.valid).toBe(false);
    expect(result.errors).toBeDefined();
  });

  it('validateJson returns valid and data for well-formed CONTEXT JSON', () => {
    const artifact = {
      schemaVersion: 2,
      feature: 'test-feature',
      title: 'Test',
      discussedAt: '2024-06-01T12:00:00Z',
      memoryEpicId: 'cn-test1',
      status: 'discussed',
    };
    const result = validateJson('CONTEXT', JSON.stringify(artifact));
    expect(result.valid).toBe(true);
    expect(result.data).toBeDefined();
  });

  it('validateJson does not include data on schema failure', () => {
    const result = validateJson('VERIFY', '{}');
    expect(result.valid).toBe(false);
    expect(result.data).toBeUndefined();
  });
});

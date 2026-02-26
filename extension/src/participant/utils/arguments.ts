export function parseFeatureArgs(args: string): { feature: string; rest: string } {
  const parts = args.trim().split(/\s+/).filter(Boolean);
  return { feature: parts[0] ?? '', rest: parts.slice(1).join(' ') };
}

export function isValidFeatureSlug(feature: string): boolean {
  if (!feature) return false;
  if (feature.includes('/') || feature.includes('\\') || feature.includes('..')) return false;
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(feature);
}

export function parsePlanNumber(raw: string | undefined): number | null {
  if (!raw) return 1;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 99) {
    return null;
  }
  return parsed;
}

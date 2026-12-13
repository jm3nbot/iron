export function sameField(key: string, left: unknown, right: unknown) {
  // Postgres returns +00:00 for UTC. Browser optimistic dates use Z.
  if (key === "archivedAt" && typeof left === "string" && typeof right === "string") {
    return Date.parse(left) === Date.parse(right);
  }
  return JSON.stringify(left) === JSON.stringify(right);
}

/** Compare only edited fields: independent edits on two devices can safely merge. */
export function conflictingFields(
  current: Record<string, unknown>,
  base: Record<string, unknown> | null,
  patch: Record<string, unknown>,
) {
  return Object.keys(patch).filter((key) => {
    if (sameField(key, current[key], patch[key])) return false;
    return !base || !(key in base) || !sameField(key, current[key], base[key]);
  });
}

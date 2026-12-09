// Telling a JSON object ({…}) from everything else JSON can hold. One place for
// the check the section cleaner, the job pages, FileDrop's answers and the
// endpoints' request reader all need.

/** True for a plain object: not null, not a list, not a number or text. */
export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

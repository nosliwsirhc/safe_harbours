// DB-driven redirects (binding: DB). Applied in src/middleware.ts before the edge
// cache lookup, so a retired/moved URL 301s straight from the edge. The whole set
// is small and read on nearly every request, so it's held in an isolate-global
// ~60s map (one D1 read per isolate per window) rather than a query per request.
// The read that serves visitors is wrapped so a failure can never break request
// handling; the admin's reads, and every write and delete, report a failure.
import { db, requireDb } from './db';
import { createsRedirectCycle, normalizePath } from './redirect-target';

export interface Redirect {
  from: string;
  to: string;
  status: number;
}

interface Row {
  from_path: string;
  to_path: string;
  status: number;
}

// --- Isolate-global redirect map -----------------------------------------------
interface CacheEntry {
  map: Map<string, { to: string; status: number }>;
  exp: number;
}
const MAP_TTL_MS = 60_000;
let cached: CacheEntry | null = null;

async function loadMap(): Promise<Map<string, { to: string; status: number }>> {
  const map = new Map<string, { to: string; status: number }>();
  const d = db();
  if (!d) return map;
  try {
    const { results } = await d.prepare('SELECT from_path, to_path, status FROM redirects').all<Row>();
    for (const r of results) map.set(r.from_path, { to: r.to_path, status: r.status === 302 ? 302 : 301 });
  } catch {
    // leave the map empty on any error — requests just fall through to normal routing
  }
  return map;
}

async function getMap(): Promise<Map<string, { to: string; status: number }>> {
  const now = Date.now();
  if (cached && cached.exp > now) return cached.map;
  const map = await loadMap();
  cached = { map, exp: now + MAP_TTL_MS };
  return map;
}

/** Drop the isolate redirect cache (call after a write in this isolate). */
export function invalidateRedirectCache(): void {
  cached = null;
}

/** The redirect for a request path, or null. Normalises the path before matching. */
export async function lookupRedirect(pathname: string): Promise<{ to: string; status: number } | null> {
  const map = await getMap();
  if (map.size === 0) return null;
  return map.get(normalizePath(pathname)) ?? null;
}

/** All redirects, sorted by source path. Throws on a failed read. */
export async function listRedirectsStrict(): Promise<Redirect[]> {
  const d = requireDb();
  const { results } = await d.prepare('SELECT from_path, to_path, status FROM redirects ORDER BY from_path').all<Row>();
  return results.map((r) => ({ from: r.from_path, to: r.to_path, status: r.status === 302 ? 302 : 301 }));
}

/** Upsert a redirect (keyed by from_path). Caller validates + cycle-checks first. */
export async function saveRedirect(from: string, to: string, status: number): Promise<void> {
  const d = requireDb();
  await d
    .prepare(
      `INSERT INTO redirects (from_path, to_path, status, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(from_path) DO UPDATE SET to_path = excluded.to_path, status = excluded.status, updated_at = excluded.updated_at`,
    )
    .bind(from, to, status === 302 ? 302 : 301, new Date().toISOString())
    .run();
  invalidateRedirectCache();
}

/**
 * Remove a redirect by its source, given exactly as stored (the admin list sends
 * back what it was given). Nothing is tidied first, so a row saved in an odd
 * form by an older version can still be removed. Returns whether a row was
 * removed; throws on a database error.
 */
export async function deleteRedirect(from: string): Promise<boolean> {
  const d = requireDb();
  const result = await d.prepare('DELETE FROM redirects WHERE from_path = ?').bind(from).run();
  invalidateRedirectCache();
  return result.meta.changes > 0;
}

/** Would adding `from → to` create a redirect loop, given the redirects already stored? Throws on a failed read. */
export async function wouldCreateCycle(from: string, to: string): Promise<boolean> {
  return createsRedirectCycle(await listRedirectsStrict(), from, to);
}

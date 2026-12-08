// The site's one database (D1, binding `DB`).
import { env } from 'cloudflare:workers';

/**
 * The database, for a write, a delete, or a read whose failure must be reported.
 * Throws when the binding is missing, so nothing answers "saved" having saved nothing.
 */
export function requireDb(): D1Database {
  const d = db();
  if (!d) throw new Error('the database is not available');
  return d;
}

/** The database for a public page's read, or null when the binding is missing (a build, or a misconfigured Worker). */
export function db(): D1Database | null {
  const d = (env as unknown as { DB?: D1Database }).DB;
  return d ?? null;
}

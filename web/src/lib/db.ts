// The site's one database (D1, binding `DB`).
import { env } from 'cloudflare:workers';

/** The database, or null when the binding is missing (a build, or a misconfigured Worker). */
export function db(): D1Database | null {
  const d = (env as unknown as { DB?: D1Database }).DB;
  return d ?? null;
}

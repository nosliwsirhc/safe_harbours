// The Worker's settings and secrets (wrangler vars, `wrangler secret put`,
// .dev.vars locally), read as plain text. One place for the cast.
import { env } from 'cloudflare:workers';

/** A setting's value, trimmed, or '' when it is not set or blank. */
export function workerSetting(name: string): string {
  const value = (env as unknown as Record<string, unknown>)[name];
  return typeof value === 'string' ? value.trim() : '';
}

// For tests only: reads the page sections out of the seed files (web/db/seed-*.sql),
// so tests can check the editor and the save-time cleaner against the real content.
// Not imported by the site.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { KindAndBody } from './blocks';

/** A path inside web/. Tests run from that folder; plain paths (not file URLs) also work under jsdom. */
export const webPath = (path: string) => resolve(process.cwd(), path);

/** A file inside web/, as text. */
export const readWeb = (path: string) => readFileSync(webPath(path), 'utf8');

/** Every page's sections as the seed files store them: { page: [{ kind, body }] }. */
export function seededPages(): Record<string, KindAndBody[]> {
  // [\s\S], not ".": some stored text holds a U+2028 line separator, which "." does not match.
  const row = /^INSERT INTO content_blocks \(page,slot,kind,body,position,state,updated_at\) VALUES \('([^']+)','[^']+','([^']+)','([\s\S]*)',\d+,'[a-z]+','[^']*'\);$/;
  const pages: Record<string, KindAndBody[]> = {};
  for (const file of readdirSync(webPath('db')).filter((f) => /^seed-.*\.sql$/.test(f))) {
    for (const line of readWeb(`db/${file}`).split('\n')) {
      const m = row.exec(line);
      if (m) (pages[m[1]] ??= []).push({ kind: m[2], body: m[3].replaceAll("''", "'") });
      // A seeded section this reader cannot parse would silently drop out of every test that uses it.
      else if (line.startsWith('INSERT INTO content_blocks')) throw new Error(`${file}: could not read a seed row: ${line.slice(0, 120)}`);
    }
  }
  return pages;
}

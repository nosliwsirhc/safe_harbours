// Which "not found" answer an address gets. A person who followed a broken link
// gets the designed page (pages/404.astro); a bot probing for files
// (/wp-login.php, /.env) or the site's own system paths gets a plain answer, so
// the flood of such requests costs no page render and no database read.
import { SYSTEM_PREFIXES } from './reserved-slugs';

/** True when the address (without its leading slash) is not one a person would visit. */
export function isProbe(path: string): boolean {
  const parts = path.split('/');
  const last = parts[parts.length - 1] ?? '';
  return (
    /\.[A-Za-z0-9]{1,8}$/.test(last) || // a file: /wp-login.php
    parts.some((p) => p.startsWith('.') || /\.php$/i.test(p)) || // a hidden folder or a script: /.git/config, /index.php/x
    SYSTEM_PREFIXES.has(parts[0].toLowerCase())
  );
}

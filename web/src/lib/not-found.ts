// Which "not found" answer an address gets. A person who followed a broken link
// gets the designed page (pages/404.astro); a bot probing for files
// (/wp-login.php, /.env) or the site's own system paths gets a plain answer, so
// the flood of such requests costs no page render and no database read.
import { SYSTEM_PREFIXES } from './reserved-slugs';

/** True when the address (without its leading slash) is not one a person would visit. */
export function isProbe(path: string): boolean {
  const last = path.split('/').pop() ?? '';
  return /\.[A-Za-z0-9]{1,8}$/.test(last) || SYSTEM_PREFIXES.has(path.split('/')[0].toLowerCase());
}

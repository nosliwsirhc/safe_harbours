// Validation for editor-authored redirects. This is a SECURITY control, not a
// convenience: a redirect target the site sends a `Location:` header to must be
// same-origin, or the admin becomes an open-redirect generator (phishing: a
// trusted safeharbours.ca link that bounces to an attacker's site).
//
// We deliberately do NOT reuse lib/sanitize.sanitizeUrl — it allows any http(s)
// host (it's for <a href> link fields, where external links are fine). Redirect
// targets must stay on our own origin, so they're validated here instead.

// A same-origin path: starts with a single '/', and the char right after is NOT
// '/' or '\' — browsers treat a leading '//' as protocol-relative (→ other host)
// and normalise a leading '/\' the same way. No whitespace or backslashes
// anywhere (a backslash mid-path can be re-read as '/'). Query/hash are allowed,
// so /new?ref=x#top is valid; other hosts and schemes are not.
const SAME_ORIGIN_PATH = /^\/(?![/\\])[^\s\\]*$/;

/** Normalise a path for storage/matching: trimmed, leading slash, no trailing slash. */
export function normalizePath(path: string): string {
  let p = path.trim();
  if (!p.startsWith('/')) p = `/${p}`;
  if (p.length > 1) p = p.replace(/\/+$/, '');
  return p || '/';
}

/**
 * True if a path is written plainly: no %-codes and no doubled slashes. A
 * redirect's source and its target path must be plain. One address then has
 * exactly one spelling, so "is this the same address?" is a plain comparison
 * everywhere it is asked: the unique key in the database, the loop check, the
 * list of protected prefixes and the delete. (Accepting other spellings and
 * converting them was tried and kept producing new ways for those four to
 * disagree.) An accented letter is typed as itself: /café, not /caf%C3%A9.
 */
export function isPlainPath(path: string): boolean {
  return !path.includes('%') && !/\/{2,}/.test(path);
}

/**
 * A REQUEST's path in the form saved redirects are matched in. The router hands
 * over a path with accented letters and a few other characters %-encoded, so
 * /café arrives as /caf%C3%A9; decoding it gives the plain form sources are
 * saved in. On a plain path this changes nothing beyond `normalizePath`. (Rows
 * saved before sources had to be plain also go through it when the list loads.)
 */
export function redirectMatchKey(path: string): string {
  const p = normalizePath(path).replace(/\/{2,}/g, '/');
  try {
    return decodeURI(p);
  } catch {
    return p; // not valid encoding: match it as written
  }
}

/** True if `to` is a safe same-origin redirect target (a path, never another host). */
export function isSameOriginTarget(to: string): boolean {
  const v = to.trim();
  if (v.length === 0 || v.length > 2048) return false;
  if (v.includes('://')) return false; // belt-and-braces: no scheme anywhere
  return SAME_ORIGIN_PATH.test(v);
}

// First-path-segment prefixes a redirect must NOT capture — redirecting these
// would break the app or its assets (and could lock an editor out of /admin).
const PROTECTED_FROM_PREFIXES = new Set([
  'admin',
  'api',
  'media',
  'assets',
  'wp',
  'wp-content',
  'wp-includes',
  'wp-json',
  'cdn-cgi',
  '_astro',
  '_image',
]);

/** True if `from` is a path we may legitimately redirect (a public content URL). */
export function isRedirectableFrom(from: string): boolean {
  const v = from.trim();
  if (!v.startsWith('/') || v.length > 2048) return false;
  if (v.includes('://') || /[\s\\]/.test(v)) return false;
  if (/[?#]/.test(v)) return false; // a source is just a path — we match on pathname
  if (normalizePath(v) === '/') return false; // never redirect the home page from here
  const firstSegment = normalizePath(v).slice(1).split('/')[0];
  return !PROTECTED_FROM_PREFIXES.has(firstSegment);
}

/** The path portion of a target (drops ?query/#hash) — used for cycle detection. */
export function targetPath(to: string): string {
  return normalizePath(to.split(/[?#]/)[0]);
}

export type RedirectInput = { ok: true; from: string; to: string } | { ok: false; error: string };

/**
 * Check what an editor entered for a redirect. Returns the source and target in
 * the form they are stored in, or the reason to show the editor. The source is
 * judged as typed (only trimmed and without its trailing slash): nothing is
 * decoded or tidied before the checks, so what is checked is what is stored.
 */
export function readRedirectInput(rawFrom: unknown, rawTo: unknown): RedirectInput {
  const from = normalizePath(typeof rawFrom === 'string' ? rawFrom : '');
  const to = typeof rawTo === 'string' ? rawTo.trim() : '';
  if (!isRedirectableFrom(from)) {
    return { ok: false, error: 'The “from” address must be a path on this site (e.g. /old-page), without spaces, and not an app or asset path.' };
  }
  if (!isSameOriginTarget(to)) {
    return { ok: false, error: 'The “to” address must be a path on this site (e.g. /new-page). External links aren’t allowed here.' };
  }
  if (!isPlainPath(from) || !isPlainPath(to.split(/[?#]/)[0])) {
    return { ok: false, error: 'Type each address as it reads, without “%” codes or doubled slashes (for example /café, not /caf%C3%A9).' };
  }
  return { ok: true, from, to };
}

/**
 * Would adding `from → to` to these redirects create a loop? Follows the chain
 * from `to` through the existing redirects plus the proposed one; a hop back to
 * `from`, or a loop elsewhere in the chain, means yes. Addresses are compared in
 * the form the lookup matches in (`redirectMatchKey`), which for the plain paths
 * `readRedirectInput` accepts is simply the path without its trailing slash.
 */
export function createsRedirectCycle(existing: { from: string; to: string }[], from: string, to: string): boolean {
  const f = redirectMatchKey(from);
  const graph = new Map<string, string>();
  for (const r of existing) graph.set(redirectMatchKey(r.from), redirectMatchKey(targetPath(r.to)));
  graph.set(f, redirectMatchKey(targetPath(to))); // apply the proposed redirect

  let cur = redirectMatchKey(targetPath(to));
  const seen = new Set<string>([f]);
  for (let i = 0; i <= graph.size; i++) {
    if (cur === f) return true; // chain leads back to the source
    if (seen.has(cur)) return true; // a loop elsewhere in the chain
    seen.add(cur);
    const next = graph.get(cur);
    if (next === undefined) return false; // chain ends at a page that is not redirected
    cur = next;
  }
  return true; // did not end within the number of redirects: treat as a loop
}

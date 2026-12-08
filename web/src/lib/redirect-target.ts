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
 * A path in the one form redirects are matched in: normalised, repeated slashes
 * made one, %-codes decoded. A request's path arrives from the router decoded,
 * re-encoded and with repeated slashes already made one, so a source saved as
 * /caf%c3%a9, /don%27t or /old//page would otherwise never match the request for
 * the same address. Both the saved sources and the request go through this.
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

/**
 * Would adding `from → to` to these redirects create a loop? Follows the chain
 * from `to` through the existing redirects plus the proposed one; a hop back to
 * `from`, or a loop elsewhere in the chain, means yes. Every address is compared
 * in the form the lookup matches in (`redirectMatchKey`), so /x → /%78 and
 * /old//page → /old/page are seen for what they are: a page redirecting to itself.
 */
export function createsRedirectCycle(existing: { from: string; to: string }[], from: string, to: string): boolean {
  const key = (path: string) => redirectMatchKey(path);
  const f = key(from);
  const graph = new Map<string, string>();
  for (const r of existing) graph.set(key(r.from), key(targetPath(r.to)));
  graph.set(f, key(targetPath(to))); // apply the proposed redirect

  let cur = key(targetPath(to));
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

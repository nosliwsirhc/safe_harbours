// What an editor may enter for a redirect, and how redirects are compared.
//
// This is a SECURITY control, not a convenience. A redirect's target goes into
// a `Location:` header, so it must stay on this site or the admin becomes an
// open-redirect generator (a trusted safeharbours.ca link that bounces to an
// attacker's site). And a redirect's source decides which requests are taken
// over, so it must not be able to capture the site's own addresses.
//
// The rule is to ALLOW, not to refuse: an address must match a short list of
// allowed characters, and whatever passes is stored exactly as it was checked.
// One address then has one spelling, so the unique key in the database, the loop
// check, the lookup, the protected prefixes and the delete all compare the same
// text. (Refusing bad shapes one by one, or converting spellings, was tried and
// kept leaving a way for those to disagree.)
//
// We deliberately do NOT reuse lib/sanitize.sanitizeUrl for targets: it allows
// any http(s) host (it is for <a href> link fields, where outside links are fine).

/** One path segment: ASCII letters, digits, and - _ . ~ (the characters a URL never encodes). */
const SEGMENT = '[A-Za-z0-9._~-]+';
/** A whole path: one or more segments, single slashes, no trailing slash. */
const PATH = new RegExp(`^(?:/${SEGMENT})+$`);
/** What may follow a target's path: a query and/or fragment of printable ASCII, no spaces. */
const QUERY_OR_HASH = /^[?#][\x21-\x7E]*$/;
/** A "." or ".." segment. Browsers resolve these before asking, so they never mean what they say. */
const DOT_SEGMENT = /(?:^|\/)\.{1,2}(?:\/|$)/;

const MAX_LENGTH = 2048;

// First-path-segment prefixes a redirect must NOT capture — redirecting these
// would break the app or its assets (and could lock an editor out of /admin).
// Compared without regard to capitals.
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

/**
 * A REQUEST's path in the form sources are stored in: no trailing slash. (An
 * allowed source is plain ASCII, which the router hands over unchanged, so no
 * decoding is needed to match one.)
 */
export function normalizePath(path: string): string {
  let p = path.trim();
  if (!p.startsWith('/')) p = `/${p}`;
  if (p.length > 1) p = p.replace(/\/+$/, '');
  return p || '/';
}

// A same-origin path for a link the site itself follows (the forms' thank-you
// page): starts with a single '/', and the char right after is NOT '/' or '\' —
// browsers treat a leading '//' as protocol-relative (→ other host) and normalise
// a leading '/\' the same way. No whitespace or backslashes anywhere.
const SAME_ORIGIN_PATH = /^\/(?![/\\])[^\s\\]*$/;

/** True if `to` is a safe same-origin path (never another host). Used for the forms' thank-you pages. */
export function isSameOriginTarget(to: string): boolean {
  const v = to.trim();
  if (v.length === 0 || v.length > MAX_LENGTH) return false;
  if (v.includes('://')) return false; // belt-and-braces: no scheme anywhere
  return SAME_ORIGIN_PATH.test(v);
}

/** The path part of a stored target (before any ? or #). */
export function targetPath(to: string): string {
  return to.split(/[?#]/)[0];
}

/**
 * The `Location` header for a stored target, or null if it must not be followed.
 * A target saved under the rule below is already a plain path on this site. This
 * is for a row saved before the rule: it is %-encoded so the header is valid,
 * and it is dropped if it would lead to another site.
 */
export function locationFor(to: string, origin: string): string | null {
  try {
    const dest = new URL(to, origin);
    return dest.origin === new URL(origin).origin ? dest.pathname + dest.search + dest.hash : null;
  } catch {
    return null;
  }
}

export type RedirectInput = { ok: true; from: string; to: string } | { ok: false; error: string };

const refuse = (error: string): RedirectInput => ({ ok: false, error });

const ALLOWED = 'Use only letters, numbers, dashes, underscores and dots between single slashes, with no spaces or “%” codes';

/** Drop ONE trailing slash from a path longer than "/" (/old-page/ and /old-page are the same address). */
function withoutTrailingSlash(path: string): string {
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

/**
 * Check what an editor entered for a redirect. Returns the source and target
 * exactly as they will be stored, or the reason to show the editor.
 *
 * Nothing is repaired on the editor's behalf except the two things that cannot
 * change which address is meant: space around the entry, and one trailing slash.
 * Every check runs on that final text, and that final text is what is returned.
 */
export function readRedirectInput(rawFrom: unknown, rawTo: unknown): RedirectInput {
  if (typeof rawFrom !== 'string' || typeof rawTo !== 'string') return refuse('Enter both addresses.');

  // ---- the old address (source)
  const typedFrom = rawFrom.trim();
  if (typedFrom === '') return refuse('Enter the old address, starting with “/” (for example /old-page).');
  if (typedFrom.length > MAX_LENGTH) return refuse('The old address is too long.');
  if (!typedFrom.startsWith('/')) {
    return refuse('The old address must start with “/” (for example /old-page). Leave out the site name and “https://”.');
  }
  if (/[?#]/.test(typedFrom)) return refuse('The old address can’t include “?” or “#”. Enter the path only (for example /old-page).');
  const from = withoutTrailingSlash(typedFrom);
  if (from === '/') return refuse('The home page can’t be redirected from here.');
  if (!PATH.test(from)) return refuse(`${ALLOWED} (for example /old-page).`);
  if (DOT_SEGMENT.test(from)) return refuse('The old address can’t contain a “.” or “..” part.');
  if (PROTECTED_FROM_PREFIXES.has(from.slice(1).split('/')[0].toLowerCase())) {
    return refuse('That address belongs to the site itself (its admin, files or pictures) and can’t be redirected.');
  }

  // ---- the new address (target)
  const typedTo = rawTo.trim();
  if (typedTo === '') return refuse('Enter the new address, starting with “/” (for example /new-page).');
  if (typedTo.length > MAX_LENGTH) return refuse('The new address is too long.');
  if (!typedTo.startsWith('/')) {
    return refuse('The new address must be a page on this site, starting with “/” (for example /new-page). Links to other sites aren’t allowed here.');
  }
  const cut = typedTo.search(/[?#]/);
  const toPath = withoutTrailingSlash(cut === -1 ? typedTo : typedTo.slice(0, cut));
  const toRest = cut === -1 ? '' : typedTo.slice(cut);
  if (toPath !== '/' && !PATH.test(toPath)) return refuse(`${ALLOWED} (for example /new-page).`);
  if (DOT_SEGMENT.test(toPath)) return refuse('The new address can’t contain a “.” or “..” part.');
  if (toRest !== '' && !QUERY_OR_HASH.test(toRest)) {
    return refuse('After “?” or “#”, the new address may hold only plain letters, numbers and symbols, with no spaces.');
  }

  return { ok: true, from, to: toPath + toRest };
}

/**
 * Would adding `from → to` to these redirects create a loop? Follows the chain
 * from `to` through the existing redirects plus the proposed one; a hop back to
 * `from`, or a loop elsewhere in the chain, means yes.
 *
 * Addresses are compared as stored. For everything `readRedirectInput` accepts
 * that is exact: one address, one spelling. (A row saved before this rule could
 * be spelled another way; such rows are listed for clean-up at release.)
 */
export function createsRedirectCycle(existing: { from: string; to: string }[], from: string, to: string): boolean {
  const graph = new Map<string, string>();
  for (const r of existing) graph.set(r.from, targetPath(r.to));
  graph.set(from, targetPath(to)); // apply the proposed redirect

  let cur = targetPath(to);
  const seen = new Set<string>([from]);
  for (let i = 0; i <= graph.size; i++) {
    if (cur === from) return true; // chain leads back to the source
    if (seen.has(cur)) return true; // a loop elsewhere in the chain
    seen.add(cur);
    const next = graph.get(cur);
    if (next === undefined) return false; // chain ends at a page that is not redirected
    cur = next;
  }
  return true; // did not end within the number of redirects: treat as a loop
}

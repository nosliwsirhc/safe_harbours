// Which requests need a signed-in editor. src/middleware.ts asks this before any
// admin page or endpoint runs, so a new one is protected without having to
// remember its own check. (The pages and endpoints still check for themselves.)
const OPEN = new Set(['/admin/login', '/api/admin/login', '/api/admin/logout']);

export type Gate = 'open' | 'page' | 'api';

/** One path's answer: 'page' and 'api' need a signed-in editor (and say how to refuse); 'open' does not. */
export function adminGate(pathname: string | undefined): Gate {
  const path = (pathname ?? '').replace(/\/+$/, '') || '/';
  if (OPEN.has(path)) return 'open';
  if (/^\/api\/admin(\/|$)/.test(path)) return 'api';
  if (/^\/admin(\/|$)/.test(path)) return 'page';
  return 'open';
}

/**
 * The answer for a request, from every description of it the middleware has:
 * the path as the router decoded it (`context.url.pathname`, never the raw
 * request path: /%61dmin and /%2561dmin both route to /admin) and the route it
 * matched (`context.routePattern`, such as "/admin/pages/[slug]"). The strictest
 * answer wins, so the gate cannot be talked past by a path the router reads
 * differently.
 */
export function adminGateFor(...descriptions: (string | undefined)[]): Gate {
  const answers = descriptions.map(adminGate);
  if (answers.includes('api')) return 'api';
  return answers.includes('page') ? 'page' : 'open';
}

/**
 * True when a request carries anything a sign-in is read from (lib/admin.ts):
 * the password cookie, or Cloudflare Access's cookie or header. Only then is
 * the sign-in verified for a public page, so ordinary visits cost nothing.
 */
export function carriesSignIn(headers: Headers): boolean {
  return headers.has('Cf-Access-Jwt-Assertion') || /(?:^|;\s*)(?:sh_admin|CF_Authorization)=/.test(headers.get('cookie') ?? '');
}

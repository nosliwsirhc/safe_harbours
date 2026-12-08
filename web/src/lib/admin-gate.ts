// Which paths need a signed-in editor. src/middleware.ts asks this before any
// admin page or endpoint runs, so a new one is protected without having to
// remember its own check. (The pages and endpoints still check for themselves.)
const OPEN = new Set(['/admin/login', '/api/admin/login', '/api/admin/logout']);

/** 'page' and 'api' need a signed-in editor (and say how to refuse); 'open' does not. */
export function adminGate(pathname: string): 'open' | 'page' | 'api' {
  // The router matches the decoded path, so the gate must too (/%61dmin is /admin).
  let path = pathname;
  try {
    path = decodeURI(pathname);
  } catch {
    // not valid encoding: no route will match it either; judge it as written
  }
  path = path.replace(/\/+$/, '') || '/';
  if (OPEN.has(path)) return 'open';
  if (/^\/api\/admin(\/|$)/.test(path)) return 'api';
  if (/^\/admin(\/|$)/.test(path)) return 'page';
  return 'open';
}

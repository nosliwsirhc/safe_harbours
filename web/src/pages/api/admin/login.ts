import type { APIRoute } from 'astro';
import { adminToken, sessionCookie } from '../../../lib/admin';

// On-demand: the admin login. Accepts the shared secret from a plain form POST
// and, on a match, sets the session cookie and redirects into /admin. The
// password works only while Cloudflare Access is not configured (lib/admin.ts).
export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  let password = '';
  try {
    const field = (await request.formData()).get('password');
    if (typeof field === 'string') password = field;
  } catch {
    // not a form post: treated as a wrong password
  }
  // '' when no password is set, or when Cloudflare Access has replaced it.
  const tok = adminToken();

  if (!tok || password !== tok) {
    return new Response(null, { status: 303, headers: { Location: '/admin/login?e=1' } });
  }
  return new Response(null, {
    status: 303,
    headers: { Location: '/admin', 'Set-Cookie': sessionCookie(tok) },
  });
};

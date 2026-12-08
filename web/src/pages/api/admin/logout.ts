import type { APIRoute } from 'astro';
import { accessLogoutUrl } from '../../../lib/admin';

// Log out. Clears the password cookie and, when Cloudflare Access is in front of
// /admin, sends the user to Access's logout so the SSO session ends too.
// POST only, so a link or an image on another page cannot sign an editor out.
export const prerender = false;

export const POST: APIRoute = () => {
  const dest = accessLogoutUrl() ?? '/admin/login';
  return new Response(null, {
    status: 303,
    headers: {
      Location: dest,
      'Set-Cookie': 'sh_admin=; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=0',
    },
  });
};

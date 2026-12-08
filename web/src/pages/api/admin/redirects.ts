import type { APIRoute } from 'astro';
import { isAuthed } from '../../../lib/admin';
import { saveRedirect, deleteRedirect, wouldCreateCycle } from '../../../lib/redirects';
import { normalizePath, readRedirectInput } from '../../../lib/redirect-target';
import { json } from '../../../lib/json-response';

// On-demand write API for DB-driven redirects. POST adds/updates a redirect;
// DELETE removes one. Mirrors the admin-write hardening: validate every value,
// and never let a D1 write throw uncaught. The redirect TARGET is validated as
// same-origin here (NOT via sanitizeUrl) so the admin can't become an open
// redirect, and loops are rejected at write time.
export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  if (!(await isAuthed(request))) return json({ ok: false, error: 'Unauthorized' }, 401);

  let payload: { from?: unknown; to?: unknown; status?: unknown };
  try {
    payload = await request.json();
  } catch {
    return json({ ok: false, error: 'Invalid JSON' }, 400);
  }

  // One place decides what may be saved and in what form (lib/redirect-target.ts).
  const input = readRedirectInput(payload.from, payload.to);
  if (!input.ok) return json({ ok: false, error: input.error }, 400);
  const { from, to } = input;
  const status = payload.status === 302 ? 302 : 301;

  try {
    if (await wouldCreateCycle(from, to)) {
      return json({ ok: false, error: 'That would create a redirect loop. Point it at a page that isn’t itself redirected.' }, 400);
    }
    await saveRedirect(from, to, status);
  } catch (err) {
    console.error('admin/redirects: save failed', err);
    return json({ ok: false, error: 'Could not save the redirect. Please try again.' }, 500);
  }

  return json({ ok: true, from, to, status });
};

export const DELETE: APIRoute = async ({ request }) => {
  if (!(await isAuthed(request))) return json({ ok: false, error: 'Unauthorized' }, 401);

  let payload: { from?: string };
  try {
    payload = await request.json();
  } catch {
    return json({ ok: false, error: 'Invalid JSON' }, 400);
  }
  const from = normalizePath(payload.from ?? '');
  if (!from || from === '/') return json({ ok: false, error: 'from required' }, 400);

  try {
    await deleteRedirect(from);
  } catch (err) {
    console.error('admin/redirects: delete failed', err);
    return json({ ok: false, error: 'Could not delete the redirect. Please try again.' }, 500);
  }

  return json({ ok: true });
};

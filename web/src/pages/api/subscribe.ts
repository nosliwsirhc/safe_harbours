import type { APIRoute } from 'astro';
import { env as workerEnv } from 'cloudflare:workers';
import { isValidEmail, oneLine, textField } from '../../lib/form';
import { renderEmail } from '../../lib/email';
import { thankYouPathFor } from '../../lib/content';
import { checkTurnstile } from '../../lib/turnstile';
import { json } from '../../lib/json-response';

// On-demand newsletter signup. Adds the subscriber to the account's Resend
// Contacts (POST /contacts — the modern replacement for the now-deprecated
// per-Audience contacts API, so no audience id is needed). If that call fails it
// falls back to emailing the team so no signup is ever lost. Protected by the
// form's Cloudflare Turnstile widget plus a honeypot (`company`).
export const prerender = false;

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const env = workerEnv as unknown as Record<string, string | undefined>;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ ok: false, error: 'Invalid request.' }, 400);
  }
  if (typeof raw !== 'object' || raw === null) return json({ ok: false, error: 'Invalid request.' }, 400);
  const data = raw as Record<string, unknown>;

  // Honeypot: real users leave this empty.
  if (textField(data.company, 200)) return json({ ok: true });

  // The form's spam check (Cloudflare Turnstile) must pass. A site deployed
  // without its secret refuses the form; it does not wave everything through.
  const check = await checkTurnstile({
    secret: env.TURNSTILE_SECRET_KEY,
    token: textField(data.token, 4000),
    ip: clientAddress,
    dev: import.meta.env.DEV,
  });
  if (check === 'not-configured') {
    console.error('[subscribe] TURNSTILE_SECRET_KEY is not set; refusing the form.');
    return json({ ok: false, error: 'Sign-up is not available right now. Please email us.' }, 503);
  }
  if (check !== 'passed') {
    return json({ ok: false, error: 'Verification failed. Please complete the check and try again.' }, 400);
  }

  const name = oneLine(data.name, 120);
  const email = textField(data.email, 254);
  if (!isValidEmail(email)) {
    return json({ ok: false, error: 'Please enter a valid email address.' }, 422);
  }
  // Which form they came from (footer vs Resources sign-up) — also the conversion
  // config key for the per-form thank-you redirect.
  const source = oneLine(data.source, 80) || 'Website form';

  const apiKey = env.RESEND_TOKEN ?? env.RESEND_API_KEY;
  if (!apiKey) {
    if (import.meta.env.DEV) return json({ ok: true, dev: true, redirect: await thankYouPathFor(source) });
    return json({ ok: false, error: 'Subscriptions are not configured yet. Please email us.' }, 500);
  }

  // Add the subscriber to the account's Resend Contacts. No audience id needed
  // (the per-Audience API is deprecated in favour of Segments/Topics). Resend
  // upserts by email, so re-submits are harmless. The `source` property records
  // which form they came from (footer newsletter vs Resources sign-up) so the
  // team can build a Segment on it.
  const sp = name.indexOf(' ');
  try {
    const res = await fetch('https://api.resend.com/contacts', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        email,
        first_name: sp === -1 ? name : name.slice(0, sp),
        last_name: sp === -1 ? '' : name.slice(sp + 1),
        unsubscribed: false,
        properties: { source: source },
      }),
    });
    // 2xx = added (or already present). On any other status fall through to the
    // email backstop so the signup isn't lost.
    if (res.ok) return json({ ok: true, redirect: await thankYouPathFor(source) });
  } catch {
    /* fall through to email backstop */
  }

  // Fallback: the contacts call failed (e.g. the API key lacks contacts
  // permission) — notify the team by email so the signup is still captured.
  const to = env.CONTACT_TO ?? 'info@safeharbours.ca';
  const from = env.CONTACT_FROM ?? 'Safe Harbours <noreply@safeharbours.ca>';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [to],
        reply_to: email,
        subject: 'New newsletter subscriber',
        html: renderEmail({
          tag: 'Newsletter',
          tagAccent: 'coral',
          title: name || 'New subscriber',
          subtitle: name ? 'Joined the newsletter' : 'A new email joined the newsletter',
          preheader: `${name || email} joined the newsletter`,
          email,
          rows: [{ label: 'Source', value: source }],
        }),
        text: `New newsletter signup\n\nName: ${name || '(not provided)'}\nEmail: ${email}\nSource: ${source}\n`,
      }),
    });
    if (!res.ok) return json({ ok: false, error: 'Could not subscribe right now. Please try again.' }, 502);
  } catch {
    return json({ ok: false, error: 'Could not reach our mail service. Please try again.' }, 502);
  }

  return json({ ok: true, redirect: await thankYouPathFor(source) });
};

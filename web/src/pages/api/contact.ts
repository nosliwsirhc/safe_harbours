import type { APIRoute } from 'astro';
// Worker environment (bindings, vars, secrets).
import { env as workerEnv } from 'cloudflare:workers';
import { isValidEmail, isValidPhone, oneLine, textField } from '../../lib/form';
import { renderEmail } from '../../lib/email';
import { thankYouPathFor } from '../../lib/content';
import { checkTurnstile } from '../../lib/turnstile';
import { json } from '../../lib/json-response';

// On-demand: runs as a Cloudflare Worker route, not prerendered.
export const prerender = false;

// The longest message accepted. The forms' message boxes stop a little short of
// it, because forms.js puts the chosen city in front of the message.
const MAX_MESSAGE = 5000;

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

  // Each field is read as text and cut to a sensible length. The name and the
  // category go into the email's subject line, so they are kept to one line.
  const first = oneLine(data.first, 80);
  const last = oneLine(data.last, 80);
  const email = textField(data.email, 254);
  const phone = textField(data.phone, 40);
  const role = oneLine(data.role, 80) || 'Website contact';
  // The message is the one field where cutting would lose what the person wrote,
  // so an over-long one is refused with a reason instead (below).
  const rawMessage = typeof data.msg === 'string' && data.msg.trim() ? data.msg : data.message;
  const message = typeof rawMessage === 'string' ? rawMessage.trim() : '';

  // Honeypot (a field people never see): bots fill it; humans don't.
  if (textField(data.hp, 200)) return json({ ok: true });

  // 1) The form's spam check (Cloudflare Turnstile) must pass. A site deployed
  //    without its secret refuses the form; it does not wave everything through.
  const check = await checkTurnstile({
    secret: env.TURNSTILE_SECRET_KEY,
    token: textField(data.token, 4000),
    ip: clientAddress,
    dev: import.meta.env.DEV,
  });
  if (check === 'not-configured') {
    console.error('[contact] TURNSTILE_SECRET_KEY is not set; refusing the form.');
    return json({ ok: false, error: 'This form is not available right now. Please call us.' }, 503);
  }
  if (check !== 'passed') {
    return json({ ok: false, error: 'Verification failed. Please complete the check and try again.' }, 400);
  }

  // 2) Server-side validation — mirror the form's required (*) fields: email + phone.
  if (message.length > MAX_MESSAGE) {
    return json({ ok: false, error: `Your message is too long (${MAX_MESSAGE.toLocaleString('en-CA')} characters at most). Please shorten it and send again.` }, 422);
  }
  const missing: string[] = [];
  if (!isValidEmail(email)) missing.push('a valid email address');
  if (!isValidPhone(phone)) missing.push('a 10-digit phone number');
  if (missing.length) {
    return json({ ok: false, error: `Please include ${missing.join(', ')}.` }, 422);
  }

  // 3) Send via Resend.
  // RESEND_TOKEN is a per-Worker secret set in this project's Cloudflare
  // dashboard — distinct from any sibling site's key.
  const apiKey = env.RESEND_TOKEN ?? env.RESEND_API_KEY;
  const to = env.CONTACT_TO ?? 'info@safeharbours.ca';
  const from = env.CONTACT_FROM ?? 'Safe Harbours <noreply@safeharbours.ca>';
  if (!apiKey) {
    if (import.meta.env.DEV) {
      console.warn('[contact] No RESEND_TOKEN set — skipping send (dev only).');
      return json({ ok: true, dev: true, redirect: await thankYouPathFor(role) });
    }
    return json({ ok: false, error: 'The contact form is not configured. Please call us.' }, 500);
  }

  const fullName = `${first} ${last}`.trim();
  const text =
    `New website inquiry\n\n` +
    `Category: ${role}\n` +
    `Name: ${fullName}\n` +
    `Email: ${email || '(not provided)'}\n` +
    `Phone: ${phone || '(not provided)'}\n\n` +
    `${message}\n`;

  const isFoster = /foster/i.test(role);
  const html = renderEmail({
    tag: role,
    tagAccent: 'gold',
    title: fullName || 'New inquiry',
    subtitle: isFoster ? 'Interested in becoming a foster parent' : 'Sent a message through the website',
    preheader: `${fullName || 'New inquiry'} — ${email || phone || 'no contact info'}`,
    email: email || undefined,
    phone: phone || undefined,
    message: message || undefined,
  });

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [to],
        reply_to: email || undefined,
        // Prefix the subject with the category so the team can filter/route
        // (e.g. "[Recruitment: Foster Parents] …").
        subject: `[${role}] New inquiry from ${fullName}`.trim(),
        html,
        text,
      }),
    });
    if (!res.ok) {
      return json({ ok: false, error: 'We could not send your message. Please call us instead.' }, 502);
    }
  } catch {
    return json({ ok: false, error: 'We could not reach our mail service. Please call us instead.' }, 502);
  }

  return json({ ok: true, redirect: await thankYouPathFor(role) });
};

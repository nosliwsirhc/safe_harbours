// Sends each contact-form enquiry to FileDrop, the agency's records system,
// which keeps it and files it under Safe Harbours. The email to the team
// (api/contact.ts) stays the safety net: this runs alongside it, whether or not
// that email was sent, in the background, and never changes the visitor's answer.
//
// Off until FILEDROP_ENQUIRY_KEY is set on the Worker; then FILEDROP_URL is
// needed too. FileDrop's rules (its plan for website enquiries, section 7): a
// POST to /api/website/enquiries signed with Standard Webhooks headers, the
// same webhook-id on every retry (FileDrop files each id once), a fresh
// timestamp and signature on every attempt. 5xx answers and network failures
// are retried; anything else is not. If FileDrop never takes it, an alert email
// with the enquiry goes to ALERT_TO (or the team's address), so it can be
// entered by hand.
//
// Adapted from the sister site's tested sender, which follows the same rules.
import { env } from 'cloudflare:workers';
import { fileDropBody, type Enquiry } from './enquiry';
import { contactTo, resendApiKey, sendEmail } from './resend';
import { importWebhookKey, signWebhook } from './webhook-signature';

const PATH = '/api/website/enquiries';
// FileDrop's edge refuses a request without a User-Agent.
const USER_AGENT = 'SafeHarboursWebsite/1.0 (+https://www.safeharbours.ca)';
// FileDrop refuses bodies over 32 KB; the form's limits keep a real enquiry well under.
const MAX_BODY_BYTES = 32 * 1024;

// Cloudflare keeps background work alive for about 30 seconds after the reply.
// Attempts stop starting after ATTEMPTS_BUDGET_MS, leaving time for the alert.
const ATTEMPTS_BUDGET_MS = 17_000;
const ATTEMPT_TIMEOUT_MS = 6_000;
// Waits before the second, third and fourth attempts.
const BACKOFF_MS = [1_000, 2_000, 4_000];

const LOG = '[contact/filedrop]';
const settings = () => env as unknown as Record<string, string | undefined>;

/** A way to keep work running after the reply: the Worker's ctx.waitUntil. */
export type KeepAlive = (work: Promise<unknown>) => void;

/** Why an enquiry didn't reach FileDrop: for the log and the alert, never holding anything the visitor typed. */
interface Failure {
  reason: string;
  todo: string;
}

const isJson = (res: Response) => (res.headers.get('content-type') ?? '').toLowerCase().includes('json');
// Let go of an answer's body without reading it, so it doesn't hold a connection.
const discard = (res: Response) => res.body?.cancel().catch(() => undefined);

/** FileDrop's error answers are application/problem+json with a `code`; only a plain short code is kept. */
async function problemCode(res: Response): Promise<string> {
  if (!isJson(res)) {
    await discard(res);
    return '';
  }
  try {
    const body: unknown = await res.json();
    const code = typeof body === 'object' && body !== null && 'code' in body ? body.code : undefined;
    return typeof code === 'string' && /^[\w.:-]{1,64}$/.test(code) ? code : '';
  } catch {
    return '';
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A 4xx or 3xx answer: the same request would get the same answer. */
function refused(status: number, code: string): Failure {
  const reason = `FileDrop refused it: HTTP ${status}${code ? ` (${code})` : ''}.`;
  const hand = 'Enter the enquiry in FileDrop by hand.';
  if (status === 401) return { reason, todo: `FileDrop did not accept the website's signature: FILEDROP_ENQUIRY_KEY on the Worker does not match the key FileDrop has for this website, or the Worker's clock is off. ${hand}` };
  if (status === 403 || status === 429) return { reason, todo: `FileDrop's firewall turned it away (${status === 429 ? 'too many requests' : 'blocked'}). ${hand}` };
  if (status === 404 || (status >= 300 && status < 400)) return { reason, todo: `Check FILEDROP_URL on the Worker: it should be FileDrop's address, such as https://<FileDrop host>, with no path. ${hand}` };
  return { reason, todo: `FileDrop found something in the enquiry it would not take. ${hand}` };
}

/** Post the enquiry, retrying FileDrop's 5xx answers and network failures with the same id. Null once FileDrop has it. */
async function post(url: string, secret: string, enquiry: Enquiry): Promise<Failure | null> {
  let key: CryptoKey;
  try {
    key = await importWebhookKey(secret);
  } catch {
    return { reason: 'FILEDROP_ENQUIRY_KEY on the website is not a valid whsec_ signing key.', todo: 'Set FILEDROP_ENQUIRY_KEY on the Worker to the key FileDrop gave for this website.' };
  }
  const body = fileDropBody(enquiry);
  if (new TextEncoder().encode(body).length > MAX_BODY_BYTES) {
    return { reason: 'The enquiry is larger than FileDrop accepts (32 KB).', todo: 'Enter it in FileDrop by hand.' };
  }

  const id = crypto.randomUUID();
  const started = Date.now();
  let last: Failure;
  for (let attempt = 0; ; attempt++) {
    const left = ATTEMPTS_BUDGET_MS - (Date.now() - started);
    try {
      const timestamp = Math.floor(Date.now() / 1000);
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'user-agent': USER_AGENT,
          'webhook-id': id,
          'webhook-timestamp': String(timestamp),
          'webhook-signature': await signWebhook(key, id, timestamp, body),
        },
        body,
        // A redirect would turn the POST into a GET; FileDrop doesn't redirect.
        redirect: 'manual',
        signal: AbortSignal.timeout(Math.min(ATTEMPT_TIMEOUT_MS, left)),
      });
      // 201 new, 200 already received, both JSON. Any other success is not FileDrop.
      if (res.ok) {
        const filed = (res.status === 200 || res.status === 201) && isJson(res);
        await discard(res);
        if (filed) return null;
        return { reason: `The address in FILEDROP_URL answered HTTP ${res.status}, which is not an answer from FileDrop.`, todo: "Check FILEDROP_URL on the Worker: it should be FileDrop's address, with no path. Enter the enquiry in FileDrop by hand." };
      }
      const code = await problemCode(res);
      console.error(`${LOG} FileDrop answered HTTP ${res.status}${code ? ` (${code})` : ''} on attempt ${attempt + 1}.`);
      if (res.status < 500) return refused(res.status, code);
      last = { reason: `FileDrop answered HTTP ${res.status}${code ? ` (${code})` : ''}, ${attempt + 1} ${attempt ? 'times' : 'time'}.`, todo: '' };
    } catch (err) {
      const why = err instanceof Error && err.name === 'TimeoutError' ? 'timed out' : 'failed';
      console.error(`${LOG} Attempt ${attempt + 1} to reach FileDrop ${why}:`, err instanceof Error ? err.message : err);
      last = { reason: `FileDrop could not be reached (${attempt + 1} ${attempt ? 'tries' : 'try'}, the last one ${why}).`, todo: '' };
    }
    const wait = BACKOFF_MS[attempt] as number | undefined;
    // Another attempt only if it would still have at least two seconds.
    if (wait === undefined || ATTEMPTS_BUDGET_MS - (Date.now() - started) < wait + 2_000) break;
    await sleep(wait);
  }
  return { ...last, todo: 'FileDrop may be down. Enter the enquiry in FileDrop by hand, and check FileDrop is working.' };
}

/** Email the alert address that an enquiry didn't reach FileDrop, with the enquiry, so it can be entered by hand. */
async function alert(failure: Failure, enquiryText: string, emailSent: Promise<boolean>): Promise<void> {
  const apiKey = resendApiKey();
  if (!apiKey) {
    console.error(`${LOG} Could not send the alert: RESEND_TOKEN is not set on the Worker.`);
    return;
  }
  const to = (settings().ALERT_TO ?? contactTo()).split(',').map((s) => s.trim()).filter(Boolean);
  // The email usually finished long ago; don't let a hung one hold the alert.
  const sent = await Promise.race([emailSent, sleep(3_000).then(() => null)]);
  const emailLine =
    sent === true ? 'sent, so the team should have this enquiry too.' : sent === false ? 'NOT sent either. This alert is the only copy of the enquiry.' : 'still sending when this alert was written. Check the mailbox for it.';
  const text =
    `An enquiry from the website's contact form did not reach FileDrop.\n\n` +
    `What happened: ${failure.reason}\n` +
    `The email to the team: ${emailLine}\n\n` +
    `What to do: ${failure.todo}\n\n` +
    `The enquiry:\n\n${enquiryText}`;
  const accepted = await sendEmail(apiKey, { to, subject: 'Website enquiry not saved in FileDrop', text }, LOG);
  if (!accepted) console.error(`${LOG} The alert was not sent.`);
}

async function forward(enquiry: Enquiry, enquiryText: string, emailSent: Promise<boolean>): Promise<void> {
  const secret = settings().FILEDROP_ENQUIRY_KEY?.trim() ?? '';
  let url: URL | null;
  try {
    url = new URL(PATH, settings().FILEDROP_URL);
  } catch {
    url = null;
  }
  const failure =
    !url || (url.protocol !== 'https:' && !(import.meta.env.DEV && url.protocol === 'http:'))
      ? { reason: 'FILEDROP_URL on the website is missing or is not an https:// address.', todo: "Set FILEDROP_URL on the Worker to FileDrop's address, such as https://<FileDrop host>." }
      : await post(url.href, secret, enquiry);
  if (!failure) return;
  console.error(`${LOG} The enquiry did not reach FileDrop. ${failure.reason}`);
  await alert(failure, enquiryText, emailSent);
}

/**
 * Send the enquiry to FileDrop in the background, if it is set up (does nothing
 * until FILEDROP_ENQUIRY_KEY is set). `enquiryText` is the enquiry as the team's
 * email shows it, and `emailSent` whether that email went out, both for the
 * alert. Never throws.
 */
export function forwardToFileDrop(keepAlive: KeepAlive | undefined, enquiry: Enquiry, enquiryText: string, emailSent: Promise<boolean>): void {
  if (!settings().FILEDROP_ENQUIRY_KEY?.trim()) return;
  const work = forward(enquiry, enquiryText, emailSent).catch((err: unknown) => {
    console.error(`${LOG} Unexpected error:`, err instanceof Error ? err.message : err);
  });
  if (keepAlive) keepAlive(work);
  else console.warn(`${LOG} No waitUntil available; FileDrop may not get the enquiry before the Worker stops.`);
}

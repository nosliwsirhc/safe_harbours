// Sending email through Resend (https://resend.com), shared by the form
// endpoints and the FileDrop alert. One place that knows Resend's address,
// its headers and what counts as accepted.
import { site } from '../data/site';
import { workerSetting } from './worker-env';

export const DEFAULT_FROM = 'Safe Harbours <noreply@safeharbours.ca>';

/** The Resend key (RESEND_TOKEN, or the older name RESEND_API_KEY), or '' when not set. */
export const resendApiKey = (): string => workerSetting('RESEND_TOKEN') || workerSetting('RESEND_API_KEY');
/** Where enquiries go (the site's published address unless CONTACT_TO is set), and who they come from. */
export const contactTo = (): string => workerSetting('CONTACT_TO') || site.email;
export const contactFrom = (): string => workerSetting('CONTACT_FROM') || DEFAULT_FROM;
/** Where job applications go: HR_TO, and until it is set, the enquiry mailbox (owner, 2026-12-08). */
export const hrTo = (): string => workerSetting('HR_TO') || contactTo();

/** A file sent with an email. Resend takes the content as base64 (at most 40 MB an email, after encoding). */
export interface EmailAttachment {
  filename: string;
  content: string;
}

/**
 * Bytes as base64, for an attachment. In pieces whose size divides by 3, so each
 * encodes on its own and no 10 MB intermediate text is built; and a piece at a
 * time, since passing every byte to one call would overflow the call stack.
 */
export function toBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 0x6000) parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 0x6000))));
  return parts.join('');
}

export interface EmailMessage {
  to: string[];
  subject: string;
  text: string;
  html?: string;
  reply_to?: string;
  attachments?: EmailAttachment[];
}

/** Send one email. True when Resend accepted it; never throws. */
export async function sendEmail(apiKey: string, message: EmailMessage, log: string): Promise<boolean> {
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: contactFrom(), ...message }),
      // An attachment (a 10 MB résumé is about 14 MB to send) takes longer.
      signal: AbortSignal.timeout(message.attachments?.length ? 30_000 : 10_000),
    });
    await res.body?.cancel().catch(() => undefined); // nothing in the answer is used
    if (!res.ok) console.error(`${log} Resend answered HTTP ${res.status}.`);
    return res.ok;
  } catch (err) {
    console.error(`${log} Resend could not be reached:`, err instanceof Error ? err.message : err);
    return false;
  }
}

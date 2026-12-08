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

export interface EmailMessage {
  to: string[];
  subject: string;
  text: string;
  html?: string;
  reply_to?: string;
}

/** Send one email. True when Resend accepted it; never throws. */
export async function sendEmail(apiKey: string, message: EmailMessage, log: string): Promise<boolean> {
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: contactFrom(), ...message }),
      signal: AbortSignal.timeout(10_000),
    });
    await res.body?.cancel().catch(() => undefined); // nothing in the answer is used
    if (!res.ok) console.error(`${log} Resend answered HTTP ${res.status}.`);
    return res.ok;
  } catch (err) {
    console.error(`${log} Resend could not be reached:`, err instanceof Error ? err.message : err);
    return false;
  }
}

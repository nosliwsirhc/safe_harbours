// Sending email through Resend (https://resend.com), shared by the form
// endpoints and the FileDrop alert. One place that knows Resend's address,
// its headers and what counts as accepted.
import { env } from 'cloudflare:workers';

export const DEFAULT_CONTACT_TO = 'info@safeharbours.ca';
export const DEFAULT_FROM = 'Safe Harbours <noreply@safeharbours.ca>';

const settings = () => env as unknown as Record<string, string | undefined>;

/** The Resend key (RESEND_TOKEN, or the older name RESEND_API_KEY), or '' when not set. */
export const resendApiKey = (): string => settings().RESEND_TOKEN ?? settings().RESEND_API_KEY ?? '';
/** Where enquiries go, and who they come from. */
export const contactTo = (): string => settings().CONTACT_TO ?? DEFAULT_CONTACT_TO;
export const contactFrom = (): string => settings().CONTACT_FROM ?? DEFAULT_FROM;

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
    if (!res.ok) console.error(`${log} Resend answered HTTP ${res.status}.`);
    return res.ok;
  } catch (err) {
    console.error(`${log} Resend could not be reached:`, err instanceof Error ? err.message : err);
    return false;
  }
}

// The spam check on the public forms (Cloudflare Turnstile). The browser widget
// gives the form a token; the server asks Cloudflare whether that token is real.
const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

// Cloudflare's published test pair: the widget always passes and the secret
// accepts any token. For local development only. A deployed site with no keys
// set must refuse the form, not fall back to these.
export const TEST_SITE_KEY = '1x00000000000000000000AA';
const TEST_SECRET = '1x0000000000000000000000000000000AA';

export type TurnstileResult = 'passed' | 'failed' | 'not-configured';

/** Ask Cloudflare whether `token` is a real pass. `dev` allows the test secret when none is set. */
export async function checkTurnstile(opts: { secret: string | undefined; token: string; ip?: string; dev: boolean }): Promise<TurnstileResult> {
  let secret = opts.secret ?? '';
  if (secret === '' && opts.dev) secret = TEST_SECRET; // an empty secret counts as none
  if (!secret) return 'not-configured';
  if (!opts.token) return 'failed';
  try {
    const body = new URLSearchParams({ secret, response: opts.token });
    if (opts.ip) body.set('remoteip', opts.ip);
    const r = await fetch(VERIFY_URL, { method: 'POST', body });
    const result: unknown = await r.json();
    return typeof result === 'object' && result !== null && 'success' in result && result.success === true ? 'passed' : 'failed';
  } catch {
    return 'failed'; // could not reach Cloudflare: treat as not verified
  }
}

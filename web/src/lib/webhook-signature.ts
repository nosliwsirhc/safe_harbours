// Standard Webhooks signatures (https://www.standardwebhooks.com), the scheme
// Svix and Resend use, for the enquiries the site sends to FileDrop
// (lib/filedrop.ts). The same code signs the sister site's enquiries; it uses
// the Workers runtime's own Web Crypto, no library.
//   - the signed text is `${webhook-id}.${webhook-timestamp}.${exact body}`;
//   - the key is the base64 part of the `whsec_…` secret FileDrop gives;
//   - the header value is `v1,<base64 HMAC-SHA256>`.

const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** The signing key from a `whsec_…` secret. Throws if the secret is malformed: a setting to fix, not a bad request. */
export async function importWebhookKey(secret: string): Promise<CryptoKey> {
  const value = secret.trim();
  if (!value.startsWith('whsec_')) throw new Error('not a whsec_ key');
  return crypto.subtle.importKey('raw', fromBase64(value.slice('whsec_'.length)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

/** The `webhook-signature` value for a request: sign the exact body text that is sent. */
export async function signWebhook(key: CryptoKey, id: string, timestamp: number, body: string): Promise<string> {
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${timestamp}.${body}`)));
  return `v1,${btoa(String.fromCharCode(...mac))}`;
}

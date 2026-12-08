import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkTurnstile } from './turnstile';

const answer = (success: boolean) => vi.fn(() => Promise.resolve(new Response(JSON.stringify({ success }))));
const sentBody = (f: ReturnType<typeof answer>) => ((f.mock.calls[0] as unknown[])[1] as { body: URLSearchParams }).body;
const sentSecret = (f: ReturnType<typeof answer>) => sentBody(f).get('secret');

afterEach(() => vi.unstubAllGlobals());

describe('the spam check on the public forms', () => {
  it('refuses the form when the deployed site has no secret set', async () => {
    const fetchMock = answer(true);
    vi.stubGlobal('fetch', fetchMock);
    expect(await checkTurnstile({ secret: undefined, token: 'anything', dev: false })).toBe('not-configured');
    expect(await checkTurnstile({ secret: '', token: 'anything', dev: false })).toBe('not-configured');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses Cloudflare's test secret only in local development", async () => {
    const fetchMock = answer(true);
    vi.stubGlobal('fetch', fetchMock);
    expect(await checkTurnstile({ secret: undefined, token: 't', dev: true })).toBe('passed');
    expect(sentSecret(fetchMock)).toBe('1x0000000000000000000000000000000AA');
  });

  it('sends the real secret when there is one, in development too', async () => {
    const fetchMock = answer(true);
    vi.stubGlobal('fetch', fetchMock);
    expect(await checkTurnstile({ secret: 'real-secret', token: 't', ip: '203.0.113.9', dev: true })).toBe('passed');
    expect(sentSecret(fetchMock)).toBe('real-secret');
    expect(sentBody(fetchMock).get('response')).toBe('t');
    expect(sentBody(fetchMock).get('remoteip')).toBe('203.0.113.9');
  });

  it('treats an empty secret as none', async () => {
    const fetchMock = answer(true);
    vi.stubGlobal('fetch', fetchMock);
    expect(await checkTurnstile({ secret: '', token: 't', dev: true })).toBe('passed');
    expect(sentSecret(fetchMock)).toBe('1x0000000000000000000000000000000AA');
  });

  it('passes only on a plain yes from Cloudflare', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ success: 'true' })))));
    expect(await checkTurnstile({ secret: 's', token: 't', dev: false })).toBe('failed');
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('<html>Bad gateway</html>', { status: 502 }))));
    expect(await checkTurnstile({ secret: 's', token: 't', dev: false })).toBe('failed');
  });

  it('fails without a token, on a refusal, and when Cloudflare cannot be reached', async () => {
    const noCall = answer(true);
    vi.stubGlobal('fetch', noCall);
    expect(await checkTurnstile({ secret: 's', token: '', dev: false })).toBe('failed');
    expect(noCall).not.toHaveBeenCalled();

    vi.stubGlobal('fetch', answer(false));
    expect(await checkTurnstile({ secret: 's', token: 't', dev: false })).toBe('failed');

    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('network'))));
    expect(await checkTurnstile({ secret: 's', token: 't', dev: false })).toBe('failed');
  });
});

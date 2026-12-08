import { describe, expect, it } from 'vitest';
import { importWebhookKey, signWebhook } from './webhook-signature';

describe('Standard Webhooks signatures', () => {
  it('match the example in the Standard Webhooks and Svix documentation', async () => {
    const key = await importWebhookKey('whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw');
    expect(await signWebhook(key, 'msg_p5jXN8AQM9LWM0D4loKWxJek', 1614265330, '{"test": 2432232314}')).toBe('v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=');
  });

  it('sign the exact text: any change to the id, time or body changes the signature', async () => {
    const key = await importWebhookKey(' whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw ');
    const base = await signWebhook(key, 'id', 1, '{"a":1}');
    expect(await signWebhook(key, 'id2', 1, '{"a":1}')).not.toBe(base);
    expect(await signWebhook(key, 'id', 2, '{"a":1}')).not.toBe(base);
    expect(await signWebhook(key, 'id', 1, '{"a": 1}')).not.toBe(base);
  });

  it('refuse a key that is not a whsec_ key or not base64', async () => {
    await expect(importWebhookKey('whsec_not base64!')).rejects.toThrow();
    await expect(importWebhookKey('changeme')).rejects.toThrow();
    await expect(importWebhookKey('MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw')).rejects.toThrow();
  });
});

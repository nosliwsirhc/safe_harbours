import { describe, expect, it } from 'vitest';
import { redirectMatchKey } from './redirect-target';

describe('matching a request to a saved redirect', () => {
  it('treats the trailing slash and a missing leading slash as the same address', () => {
    expect(redirectMatchKey('/old-page/')).toBe('/old-page');
    expect(redirectMatchKey('old-page')).toBe('/old-page');
    expect(redirectMatchKey('/old//page')).toBe('/old/page');
  });

  it('matches a source saved with %-codes to the request the router hands over', () => {
    // Saved by an editor (lower-case codes) vs. the path as the router writes it out.
    expect(redirectMatchKey('/caf%c3%a9')).toBe(redirectMatchKey('/caf%C3%A9'));
    expect(redirectMatchKey('/caf%c3%a9')).toBe(redirectMatchKey('/café'));
    expect(redirectMatchKey('/don%27t')).toBe(redirectMatchKey("/don't"));
  });

  it('keeps a badly encoded address as written instead of failing', () => {
    expect(redirectMatchKey('/100%-free')).toBe('/100%-free');
  });
});

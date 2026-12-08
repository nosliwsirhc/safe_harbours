import { describe, expect, it } from 'vitest';
import { createsRedirectCycle, redirectMatchKey } from './redirect-target';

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

describe('refusing a redirect that would loop', () => {
  const existing = [
    { from: '/a', to: '/b' },
    { from: '/b', to: '/c?ref=1' },
  ];

  it('allows a redirect to a page that is not itself redirected back', () => {
    expect(createsRedirectCycle(existing, '/old', '/a')).toBe(false);
    expect(createsRedirectCycle([], '/old', '/new#top')).toBe(false);
  });

  it('refuses a page redirecting to itself, and a chain that comes back', () => {
    expect(createsRedirectCycle([], '/old', '/old')).toBe(true);
    expect(createsRedirectCycle([], '/old', '/old/?x=1')).toBe(true);
    expect(createsRedirectCycle(existing, '/c', '/a')).toBe(true);
  });

  it('sees through a different spelling of the same address', () => {
    expect(createsRedirectCycle([], '/x', '/%78')).toBe(true);
    expect(createsRedirectCycle([], '/old//page', '/old/page')).toBe(true);
    expect(createsRedirectCycle([], '/caf%c3%a9', '/caf%C3%A9')).toBe(true);
    expect(createsRedirectCycle([{ from: '/b', to: '/%61' }], '/a', '/b')).toBe(true);
  });
});


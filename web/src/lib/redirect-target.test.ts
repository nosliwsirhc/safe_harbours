import { describe, expect, it } from 'vitest';
import { createsRedirectCycle, isPlainPath, readRedirectInput, redirectMatchKey } from './redirect-target';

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

describe('what an editor may enter for a redirect', () => {
  const ok = (from: string, to: string) => readRedirectInput(from, to);

  it('accepts a plain path and stores it without its trailing slash', () => {
    expect(ok('/old-page/', '/new-page')).toEqual({ ok: true, from: '/old-page', to: '/new-page' });
    expect(ok(' /old-page ', ' /new?ref=a%20b#top ')).toEqual({ ok: true, from: '/old-page', to: '/new?ref=a%20b#top' });
    expect(ok('/café', '/our-story')).toEqual({ ok: true, from: '/café', to: '/our-story' });
  });

  it('refuses a full web address pasted as the source, instead of saving a dead redirect', () => {
    expect(ok('https://www.example.org/old-page', '/new').ok).toBe(false);
    expect(ok('//www.example.org/old-page', '/new').ok).toBe(false);
  });

  it('refuses %-codes and doubled slashes, in the source and in the target path', () => {
    for (const from of ['/about-fostering%20', '/page%20/', '/old%20page', '/caf%c3%a9', '/%61dmin/x', '/%256dedia/photo.jpg', '/%2561', '/old//page']) {
      expect(ok(from, '/new').ok, from).toBe(false);
    }
    for (const to of ['/%78', '/%2561', '/foo%20', '/new//page']) expect(ok('/old', to).ok, to).toBe(false);
  });

  it('refuses spaces, the home page, and addresses the site itself uses', () => {
    for (const from of ['/old page', '/', '', '/admin/settings', '/api/contact', '/media/x.jpg', '/assets/a.css', '/old?x=1']) {
      expect(ok(from, '/new').ok, from).toBe(false);
    }
  });

  it('refuses a target on another site', () => {
    for (const to of ['https://example.org/', '//example.org/x', '', 'new-page']) expect(ok('/old', to).ok, to).toBe(false);
  });

  it('refuses input that is not text', () => {
    expect(readRedirectInput(5, null).ok).toBe(false);
    expect(readRedirectInput(['/old'], { to: '/new' }).ok).toBe(false);
  });

  it('gives every accepted address exactly one spelling', () => {
    // What is stored is already in the form the lookup, the loop check and the delete compare in.
    for (const from of ['/old-page', '/a/b/c', '/café', "/don't"]) {
      const r = readRedirectInput(from, '/new');
      expect(r.ok && r.from === redirectMatchKey(r.from) && isPlainPath(r.from)).toBe(true);
    }
  });
});


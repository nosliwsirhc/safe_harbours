import { describe, expect, it } from 'vitest';
import { adminGate, adminGateFor, carriesSignIn } from './admin-gate';

describe('which paths need a signed-in editor', () => {
  it('asks for sign-in on every admin page and endpoint', () => {
    for (const p of ['/admin', '/admin/', '/admin/settings', '/admin/edit/our-story', '/admin/something-new']) expect(adminGate(p)).toBe('page');
    for (const p of ['/api/admin', '/api/admin/blocks', '/api/admin/pages/publish', '/api/admin/something-new']) expect(adminGate(p)).toBe('api');
  });

  it('leaves sign-in and sign-out reachable', () => {
    for (const p of ['/admin/login', '/admin/login/', '/api/admin/login', '/api/admin/logout']) expect(adminGate(p)).toBe('open');
  });

  it('does not open a path that only looks like the sign-in page', () => {
    expect(adminGate('/admin/login/../settings')).toBe('page');
    expect(adminGate('/admin/login-anything')).toBe('page');
    expect(adminGate('/api/admin/login/extra')).toBe('api');
  });

  it('leaves the public site and the public form endpoints alone', () => {
    for (const p of ['/', '/our-story', '/administrator', '/api/contact', '/api/subscribe', '/apiary', '/media/x.jpg']) expect(adminGate(p)).toBe('open');
  });
});

describe('the gate for a request, from its decoded path and the route it matched', () => {
  it('takes the strictest answer', () => {
    expect(adminGateFor('/admin/settings', '/admin/settings')).toBe('page');
    expect(adminGateFor('/api/admin/blocks', '/api/admin/blocks')).toBe('api');
    expect(adminGateFor('/admin/pages/spring', '/admin/pages/[slug]')).toBe('page');
    expect(adminGateFor('/our-story', '/our-story')).toBe('open');
    expect(adminGateFor('/spring-campaign', '/[...slug]')).toBe('open');
  });

  it('is not talked past by an encoded path: the matched route still says admin', () => {
    // The middleware passes the router's decoded path, so these should never
    // arrive raw. If one did, the matched route alone must still close the gate.
    expect(adminGateFor('/%61dmin/settings', '/admin/settings')).toBe('page');
    expect(adminGateFor('/api/%2561dmin/blocks', '/api/admin/blocks')).toBe('api');
    expect(adminGateFor('/%2561dmin/edit/home', '/admin/edit/[page]')).toBe('page');
  });

  it('keeps sign-in and sign-out open only when path and route agree', () => {
    expect(adminGateFor('/admin/login', '/admin/login')).toBe('open');
    expect(adminGateFor('/api/admin/logout', '/api/admin/logout')).toBe('open');
    expect(adminGateFor('/admin/login', '/admin/settings')).toBe('page');
  });

  it('still asks for sign-in on an admin address no route matches', () => {
    expect(adminGateFor('/admin/nothing-here', '/404')).toBe('page');
  });
});

describe('whether a request carries anything a sign-in is read from', () => {
  const h = (init: Record<string, string>) => new Headers(init);

  it('sees the password cookie and both forms of the Cloudflare Access token', () => {
    expect(carriesSignIn(h({ cookie: 'sh_admin=x' }))).toBe(true);
    expect(carriesSignIn(h({ cookie: 'theme=dark; CF_Authorization=abc' }))).toBe(true);
    expect(carriesSignIn(h({ 'Cf-Access-Jwt-Assertion': 'abc' }))).toBe(true);
  });

  it('is false for an ordinary visitor', () => {
    expect(carriesSignIn(h({}))).toBe(false);
    expect(carriesSignIn(h({ cookie: 'theme=dark; not_sh_admin=1' }))).toBe(false);
  });
});

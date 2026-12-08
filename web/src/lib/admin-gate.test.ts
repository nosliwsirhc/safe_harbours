import { describe, expect, it } from 'vitest';
import { adminGate } from './admin-gate';

describe('which paths need a signed-in editor', () => {
  it('asks for sign-in on every admin page and endpoint', () => {
    for (const p of ['/admin', '/admin/', '/admin/settings', '/admin/edit/our-story', '/admin/something-new']) expect(adminGate(p)).toBe('page');
    for (const p of ['/api/admin', '/api/admin/blocks', '/api/admin/pages/publish', '/api/admin/something-new']) expect(adminGate(p)).toBe('api');
  });

  it('leaves sign-in and sign-out reachable', () => {
    for (const p of ['/admin/login', '/admin/login/', '/api/admin/login', '/api/admin/logout']) expect(adminGate(p)).toBe('open');
  });

  it('does not let a path past by dressing it up', () => {
    expect(adminGate('/%61dmin/settings')).toBe('page'); // the router decodes this to /admin/settings
    expect(adminGate('/admin/login/../settings')).toBe('page');
    expect(adminGate('/admin/login-anything')).toBe('page');
    expect(adminGate('/api/admin/login/extra')).toBe('api');
  });

  it('leaves the public site and the public form endpoints alone', () => {
    for (const p of ['/', '/our-story', '/administrator', '/api/contact', '/api/subscribe', '/apiary', '/media/x.jpg']) expect(adminGate(p)).toBe('open');
  });
});

import { describe, expect, it } from 'vitest';
import { FOSTER_PARENT_ROLE, fileDropBody, readScreening, screeningAnswer, screeningRows, type Enquiry } from './enquiry';

const none = { crimeConviction: null, childWelfareInvestigation: null, substanceUse: null, smoking: null };
const enquiry = (over: Partial<Enquiry> = {}): Enquiry => ({
  first: 'Sam',
  last: 'Lee',
  email: 'sam@example.org',
  phone: '(905) 555-0100',
  region: '',
  role: 'Website contact',
  message: 'Hello',
  screening: { ...none },
  ...over,
});

describe('the screening answers', () => {
  it('read "yes" and "no", and anything else as not answered', () => {
    expect(screeningAnswer('yes')).toBe(true);
    expect(screeningAnswer('no')).toBe(false);
    for (const v of ['', 'Yes', 'true', true, 1, null, undefined, ['yes']]) expect(screeningAnswer(v)).toBeNull();
  });

  it('read the four questions from a submitted form, ignoring other fields', () => {
    expect(readScreening({ crimeConviction: 'no', smoking: 'yes', other: 'yes' })).toEqual({ crimeConviction: false, childWelfareInvestigation: null, substanceUse: null, smoking: true });
  });

  it('appear in the email for a foster-parent enquiry only', () => {
    expect(screeningRows(enquiry())).toEqual([]);
    const rows = screeningRows(enquiry({ role: FOSTER_PARENT_ROLE, screening: { ...none, smoking: true, crimeConviction: false } }));
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => r.value)).toEqual(['No', 'Not answered', 'Not answered', 'Yes']);
    // Short labels for the email's label column; the full question for the plain text.
    for (const r of rows) expect(r.label.length).toBeLessThanOrEqual(30);
    expect(rows[0].question).toMatch(/convicted of a serious crime/);
  });
});

describe('what FileDrop is sent', () => {
  it('is a contact enquiry for the contact form, without screening', () => {
    const body: unknown = JSON.parse(fileDropBody(enquiry({ screening: { ...none, smoking: true } })));
    expect(body).toEqual({ type: 'enquiry.contact', data: { first: 'Sam', last: 'Lee', email: 'sam@example.org', phone: '(905) 555-0100', role: 'Website contact', message: 'Hello' } });
  });

  it('is a foster-parent enquiry for the foster-parent form, with the answers given (none turned away)', () => {
    const body: unknown = JSON.parse(fileDropBody(enquiry({ role: FOSTER_PARENT_ROLE, region: 'Hamilton', screening: { crimeConviction: true, childWelfareInvestigation: false, substanceUse: null, smoking: false } })));
    expect(body).toEqual({
      type: 'enquiry.foster_parent',
      data: {
        first: 'Sam',
        last: 'Lee',
        email: 'sam@example.org',
        phone: '(905) 555-0100',
        region: 'Hamilton',
        role: FOSTER_PARENT_ROLE,
        message: 'Hello',
        screening: { crimeConviction: true, childWelfareInvestigation: false, smoking: false },
      },
    });
  });

  it('leaves out blank fields and a screening block with no answers, and drops NUL characters', () => {
    const body = JSON.parse(fileDropBody(enquiry({ role: FOSTER_PARENT_ROLE, phone: '  ', message: 'a\u0000b' }))) as { data: Record<string, unknown> };
    expect(body.data).not.toHaveProperty('phone');
    expect(body.data).not.toHaveProperty('screening');
    expect(body.data.message).toBe('ab');
  });

  it('uses only the keys FileDrop accepts', () => {
    const body = JSON.parse(fileDropBody(enquiry({ role: FOSTER_PARENT_ROLE, region: 'x', screening: { ...none, smoking: true } }))) as { data: Record<string, unknown> };
    expect(Object.keys(body)).toEqual(['type', 'data']);
    for (const k of Object.keys(body.data)) expect(['first', 'last', 'email', 'phone', 'region', 'role', 'message', 'screening']).toContain(k);
  });
});

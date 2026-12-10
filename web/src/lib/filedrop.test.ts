// The FileDrop sender against a stand-in for FileDrop, its upload address and
// Resend (fetch is replaced): what it posts, how it retries, and when it alerts.
// FileDrop's rules: its plan for website enquiries (section 7) and for job
// applicants (section 11).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../test/cloudflare-workers';
import { forwardApplicationToFileDrop, forwardToFileDrop } from './filedrop';
import { RESUME_TYPES, type Applicant } from './job-application';

// A made-up connection code in FileDrop's form: web_ and 43 more characters.
const CODE = `web_${'Ab3-_x'.repeat(7)}Q`;
const FILEDROP = 'https://filedrop.example/api/website/enquiries';
const BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

const answer = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' },
  });

const upload = (n: number) => ({
  upload: { method: 'PUT', url: `https://bucket.example/u${n}`, headers: { 'content-type': RESUME_TYPES.pdf, 'x-amz-checksum-sha256': 'abc=', 'content-length': '6' } },
});

/** Replace fetch: FileDrop's and the upload address's answers in turn; Resend always accepts. */
function stand(answers: (() => Response)[]): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    calls.push({ url, method: init.method ?? 'GET', headers: { ...(init.headers as Record<string, string>) }, body: init.body });
    if (url.startsWith('https://api.resend.com/')) return Promise.resolve(new Response('{}', { status: 200 }));
    const next = answers.shift();
    if (!next) throw new Error(`no answer left for ${url}`);
    return Promise.resolve(next());
  });
  return calls;
}

const applicant: Applicant = {
  first: 'Sam',
  last: 'Lee',
  email: 'sam@example.org',
  phone: '9055550100',
  message: '',
  application: { cywDiploma: true, atRiskExperience: null, experienceYears: null, settings: [], settingsOther: '', preference: null, canCommuteOrRelocate: null, consentToChecks: true },
  job: { title: 'Child and Youth Worker', url: 'https://www.example.org/careers/child-and-youth-worker' },
};
const resume = { declaration: { fileName: 'cv.pdf', contentType: RESUME_TYPES.pdf, contentLength: BYTES.length, sha256: 'a'.repeat(64) }, bytes: BYTES };

/** Send the application and wait for the background work to finish. */
async function apply(): Promise<void> {
  let work: Promise<unknown> = Promise.resolve();
  forwardApplicationToFileDrop((w) => { work = w; }, applicant, resume, 'The application as HR sees it', Promise.resolve(true));
  await work;
}

const posts = (calls: Call[]) => calls.filter((c) => c.url === FILEDROP);
const puts = (calls: Call[]) => calls.filter((c) => c.method === 'PUT');
const alerts = (calls: Call[]) => calls.filter((c) => c.url.startsWith('https://api.resend.com/'));
const bodyOf = (c: Call) => JSON.parse(c.body as string) as { type: string; data: Record<string, unknown> };

beforeEach(() => {
  for (const k of Object.keys(env)) Reflect.deleteProperty(env, k);
  Object.assign(env, { FILEDROP_URL: 'https://filedrop.example', FILEDROP_CONNECTION_CODE: CODE, FILEDROP_JOB_APPLICATIONS: 'on', RESEND_TOKEN: 're_test', HR_TO: 'hr@example.org', CONTACT_TO: 'team@example.org' });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a job application to FileDrop', () => {
  it('posts it with the connection code, then uploads the exact résumé with the headers FileDrop gave (but the length, which the runtime sets)', async () => {
    const calls = stand([() => answer(201, { id: 'a1', resume: upload(1) }), () => new Response('', { status: 200 })]);
    await apply();
    const [post] = posts(calls);
    expect(bodyOf(post)).toMatchObject({ type: 'enquiry.job_application', data: { first: 'Sam', job: { title: 'Child and Youth Worker', url: 'https://www.example.org/careers/child-and-youth-worker' }, resume: { fileName: 'cv.pdf' } } });
    expect(post.headers.authorization).toBe(`Bearer ${CODE}`);
    expect(post.headers['webhook-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(post.headers).not.toHaveProperty('webhook-signature');
    expect(post.headers).not.toHaveProperty('webhook-timestamp');
    expect(puts(calls)).toHaveLength(1);
    expect(puts(calls)[0]).toMatchObject({ url: 'https://bucket.example/u1', headers: { 'content-type': RESUME_TYPES.pdf, 'x-amz-checksum-sha256': 'abc=' }, body: BYTES });
    expect(puts(calls)[0].headers).not.toHaveProperty('content-length');
    expect(alerts(calls)).toHaveLength(0);
  });

  it('sends it again without the résumé, with the same id, when FileDrop refuses the résumé', async () => {
    const calls = stand([() => answer(422, { code: 'resume_not_accepted', field: 'resume.contentType' }), () => answer(201, { id: 'a1' })]);
    await apply();
    const [first, second] = posts(calls);
    expect(posts(calls)).toHaveLength(2);
    expect(second.headers['webhook-id']).toBe(first.headers['webhook-id']);
    expect(bodyOf(second).data).not.toHaveProperty('resume');
    expect(puts(calls)).toHaveLength(0);
    expect(alerts(calls)).toHaveLength(0);
  });

  it('knows a refused résumé by its code alone, too', async () => {
    const calls = stand([() => answer(422, { code: 'resume_not_accepted' }), () => answer(201, { id: 'a1' })]);
    await apply();
    expect(posts(calls)).toHaveLength(2);
    expect(bodyOf(posts(calls)[1]).data).not.toHaveProperty('resume');
  });

  it('asks FileDrop once more for a fresh address when the upload address has expired', async () => {
    const calls = stand([
      () => answer(201, { id: 'a1', resume: upload(1) }),
      () => new Response('<Error/>', { status: 403 }),
      () => answer(200, { id: 'a1', duplicate: true, resume: upload(2) }),
      () => new Response('', { status: 200 }),
    ]);
    await apply();
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([`POST ${FILEDROP}`, 'PUT https://bucket.example/u1', `POST ${FILEDROP}`, 'PUT https://bucket.example/u2']);
    expect(posts(calls)[1].headers['webhook-id']).toBe(posts(calls)[0].headers['webhook-id']);
    expect(alerts(calls)).toHaveLength(0);
  });

  it('tries a failing upload three times, then alerts HR, who have the résumé', async () => {
    const calls = stand([
      () => answer(201, { id: 'a1', resume: upload(1) }),
      () => new Response('', { status: 503 }),
      () => new Response('', { status: 503 }),
      () => new Response('', { status: 503 }),
    ]);
    await apply();
    expect(puts(calls)).toHaveLength(3);
    const [alert] = alerts(calls);
    expect(JSON.parse(alert.body as string)).toMatchObject({ to: ['hr@example.org'], subject: 'Job application not fully saved in FileDrop' });
  });

  it('does nothing more when FileDrop already has the résumé', async () => {
    const calls = stand([() => answer(200, { id: 'a1', duplicate: true, resume: { status: 'kept' } })]);
    await apply();
    expect(calls).toHaveLength(1);
  });

  it('sends nothing until FileDrop takes job applications', async () => {
    delete env.FILEDROP_JOB_APPLICATIONS;
    const calls = stand([]);
    await apply();
    expect(calls).toHaveLength(0);
  });
});

/** Send an enquiry and wait for the background work to finish. */
async function enquire(): Promise<void> {
  let work: Promise<unknown> = Promise.resolve();
  forwardToFileDrop(
    (w) => { work = w; },
    { first: 'Sam', last: 'Lee', email: 'sam@example.org', phone: '', region: '', role: 'Website contact', message: 'Hi', screening: { crimeConviction: null, childWelfareInvestigation: null, substanceUse: null, smoking: null } },
    'The enquiry',
    Promise.resolve(true),
  );
  await work;
}

describe('an enquiry to FileDrop', () => {
  it('posts it with the connection code and an id, and no signature', async () => {
    const calls = stand([() => answer(201, { id: 'e1' })]);
    await enquire();
    const [post] = posts(calls);
    expect(post.headers.authorization).toBe(`Bearer ${CODE}`);
    expect(post.headers['webhook-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(Object.keys(post.headers).filter((h) => h.startsWith('webhook-'))).toEqual(['webhook-id']);
    expect(alerts(calls)).toHaveLength(0);
  });

  it('does not retry a refused code, and alerts the team without the code in it', async () => {
    const calls = stand([() => answer(401, { code: 'unauthorized' })]);
    await enquire();
    expect(posts(calls)).toHaveLength(1);
    expect(alerts(calls)).toHaveLength(1);
    const alert = String(alerts(calls)[0].body);
    expect(alert).toContain('Website Connections');
    expect(alert).not.toContain(CODE);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(CODE);
  });

  it('sends nothing to FileDrop, and alerts the team, when the code is not a connection code', async () => {
    for (const wrong of ['whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw', CODE.slice(0, -1), `${CODE}x`, `${CODE.slice(0, -1)}+`]) {
      env.FILEDROP_CONNECTION_CODE = wrong;
      const calls = stand([]);
      await enquire();
      expect(posts(calls), wrong).toHaveLength(0);
      const alert = String(alerts(calls)[0]?.body);
      expect(alert).toContain('FILEDROP_CONNECTION_CODE');
      expect(alert).not.toContain(wrong);
    }
  });

  it('does nothing until a code is set', async () => {
    Reflect.deleteProperty(env, 'FILEDROP_CONNECTION_CODE');
    const calls = stand([]);
    await enquire();
    expect(calls).toHaveLength(0);
  });

  it('retries a FileDrop that is briefly down with the same id, and sends no résumé step', async () => {
    const calls = stand([() => answer(503, { code: 'unavailable' }), () => answer(201, { id: 'e1' })]);
    await enquire();
    expect(posts(calls)).toHaveLength(2);
    expect(posts(calls)[1].headers['webhook-id']).toBe(posts(calls)[0].headers['webhook-id']);
    expect(bodyOf(posts(calls)[1]).type).toBe('enquiry.contact');
    expect(alerts(calls)).toHaveLength(0);
  });
});

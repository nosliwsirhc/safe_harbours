// The FileDrop sender against a stand-in for FileDrop, its upload address and
// Resend (fetch is replaced): what it posts, how it retries, and when it alerts.
// FileDrop's rules: its plan for website enquiries (section 7) and for job
// applicants (section 11).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../test/cloudflare-workers';
import { forwardApplicationToFileDrop, forwardToFileDrop } from './filedrop';
import { RESUME_TYPES, type Applicant } from './job-application';
import { importWebhookKey, signWebhook } from './webhook-signature';

// The Standard Webhooks specification's example key.
const KEY = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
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
  Object.assign(env, { FILEDROP_URL: 'https://filedrop.example', FILEDROP_ENQUIRY_KEY: KEY, FILEDROP_JOB_APPLICATIONS: 'on', RESEND_TOKEN: 're_test', HR_TO: 'hr@example.org', CONTACT_TO: 'team@example.org' });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a job application to FileDrop', () => {
  it('posts it signed, then uploads the exact résumé with the headers FileDrop gave (but the length, which the runtime sets)', async () => {
    const calls = stand([() => answer(201, { id: 'a1', resume: upload(1) }), () => new Response('', { status: 200 })]);
    await apply();
    const [post] = posts(calls);
    expect(bodyOf(post)).toMatchObject({ type: 'enquiry.job_application', data: { first: 'Sam', job: { title: 'Child and Youth Worker', url: 'https://www.example.org/careers/child-and-youth-worker' }, resume: { fileName: 'cv.pdf' } } });
    const key = await importWebhookKey(KEY);
    expect(post.headers['webhook-signature']).toBe(await signWebhook(key, post.headers['webhook-id'], Number(post.headers['webhook-timestamp']), post.body as string));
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

describe('an enquiry to FileDrop', () => {
  it('retries a FileDrop that is briefly down with the same id, and sends no résumé step', async () => {
    const calls = stand([() => answer(503, { code: 'unavailable' }), () => answer(201, { id: 'e1' })]);
    let work: Promise<unknown> = Promise.resolve();
    forwardToFileDrop(
      (w) => { work = w; },
      { first: 'Sam', last: 'Lee', email: 'sam@example.org', phone: '', region: '', role: 'Website contact', message: 'Hi', screening: { crimeConviction: null, childWelfareInvestigation: null, substanceUse: null, smoking: null } },
      'The enquiry',
      Promise.resolve(true),
    );
    await work;
    expect(posts(calls)).toHaveLength(2);
    expect(posts(calls)[1].headers['webhook-id']).toBe(posts(calls)[0].headers['webhook-id']);
    expect(bodyOf(posts(calls)[1]).type).toBe('enquiry.contact');
    expect(alerts(calls)).toHaveLength(0);
  });
});

// @vitest-environment jsdom
//
// Runs the real public form script (public/assets/forms.js) on the
// foster-parent form's fields and checks what it asks for and what it sends.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FOSTER_PARENT_ROLE, SCREENING_QUESTIONS } from './enquiry';
import { readWeb } from './seed-rows';

const formsSource = readWeb('public/assets/forms.js');

function openForm() {
  const questions = SCREENING_QUESTIONS.map(
    (q) => `<fieldset class="sh-field sh-choice"><legend>${q.question}</legend>
      <label><input type="radio" name="${q.key}" value="yes" required /> Yes</label>
      <label><input type="radio" name="${q.key}" value="no" /> No</label>
      <span class="sh-err" role="alert"></span></fieldset>`,
  ).join('');
  document.body.innerHTML = `
    <form class="sh-form" data-endpoint="/api/contact" data-role="${FOSTER_PARENT_ROLE}" novalidate>
      <div class="sh-field"><input name="first" required value="Sam" /><span class="sh-err"></span></div>
      <div class="sh-field"><input name="last" required value="Lee" /><span class="sh-err"></span></div>
      <div class="sh-field"><input name="email" type="email" required value="sam@example.org" /><span class="sh-err"></span></div>
      <div class="sh-field"><input name="phone" type="tel" required value="9055550100" /><span class="sh-err"></span></div>
      <div class="sh-field"><input name="city" required value="Hamilton" /><span class="sh-err"></span></div>
      ${questions}
      <div class="sh-field"><textarea name="msg">Hello</textarea></div>
      <div class="cf-turnstile"></div><input type="hidden" name="cf-turnstile-response" value="tok" />
      <input type="text" name="hp" value="" />
      <button type="submit">Submit</button>
      <p class="sh-form-error"></p>
    </form>`;
  const sent: Record<string, unknown>[] = [];
  vi.stubGlobal('fetch', (_url: string, init: { body: string }) => {
    sent.push(JSON.parse(init.body) as Record<string, unknown>);
    return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) });
  });
  (window as unknown as { __TS_KEY: string }).__TS_KEY = 'test-key';
  // The script is a plain browser script, not a module: run it as the page would.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- runs the shipped form script under test
  (new Function(formsSource) as () => void)();
  const form = document.querySelector('form');
  if (!form) throw new Error('the form is missing');
  const submit = async () => {
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
  };
  const answer = (key: string, value: 'yes' | 'no') => {
    const radio = document.querySelector<HTMLInputElement>(`input[name="${key}"][value="${value}"]`);
    if (!radio) throw new Error(`no ${value} answer for ${key}`);
    radio.checked = true;
  };
  return { form, sent, submit, answer };
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe('the foster-parent form script', () => {
  it('asks for an answer to every screening question before sending', async () => {
    const { sent, submit, answer } = openForm();
    answer('crimeConviction', 'no');
    await submit();
    expect(sent).toHaveLength(0);
    const errors = [...document.querySelectorAll('.sh-choice .sh-err')].map((e) => e.textContent);
    expect(errors).toEqual(['', 'Please choose Yes or No', 'Please choose Yes or No', 'Please choose Yes or No']);
  });

  it('sends the answers, the city on its own, and a "yes" like any other answer', async () => {
    const { sent, submit, answer } = openForm();
    answer('crimeConviction', 'no');
    answer('childWelfareInvestigation', 'no');
    answer('substanceUse', 'no');
    answer('smoking', 'yes');
    await submit();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      first: 'Sam',
      city: 'Hamilton',
      msg: 'Hello',
      role: FOSTER_PARENT_ROLE,
      crimeConviction: 'no',
      childWelfareInvestigation: 'no',
      substanceUse: 'no',
      smoking: 'yes',
      token: 'tok',
    });
  });
});

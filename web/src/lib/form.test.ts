import { describe, expect, it } from 'vitest';
import { oneLine, textField } from './form';

describe('reading a submitted form field', () => {
  it('trims text and cuts it to the limit', () => {
    expect(textField('  hello  ', 10)).toBe('hello');
    expect(textField('abcdefghij', 4)).toBe('abcd');
  });

  it('reads anything that is not text as empty, instead of crashing', () => {
    for (const v of [5, null, undefined, {}, ['a'], true]) expect(textField(v, 10)).toBe('');
    for (const v of [5, null, undefined, {}, ['a'], true]) expect(oneLine(v, 10)).toBe('');
  });

  it('keeps a value bound for an email subject on one line', () => {
    expect(oneLine('Website contact\r\nBcc: someone@example.org', 80)).toBe('Website contact Bcc: someone@example.org');
    expect(oneLine('a\n\n\tb', 80)).toBe('a b');
  });
});

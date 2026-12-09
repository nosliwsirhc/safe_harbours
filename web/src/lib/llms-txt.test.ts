import { describe, expect, it } from 'vitest';
import { JOB_KIND } from './job-pages';
import { llmsItem, llmsTxt } from './llms-txt';

const ORIGIN = 'https://www.safeharbours.ca';
const TODAY = '2026-12-09';

const jobPage = (slug: string, job: object, noindex = false) => ({
  slug,
  title: 'Page title',
  noindex,
  blocks: [{ kind: JOB_KIND, body: JSON.stringify({ title: 'Child and Youth Worker', city: 'Hamilton', posted: '2026-08-19', closes: '', ...job }) }],
});
const article = (slug: string, title: string, excerpt = '') => ({ slug, title, excerpt });
const headings = (txt: string) => txt.split('\n').filter((l) => l.startsWith('#'));

describe('llms.txt', () => {
  it('has the shape llmstxt.org asks for: a title, a summary, then sections of links', () => {
    const txt = llmsTxt({ articles: [article('a', 'An article')], jobPages: [jobPage('cyw', {})], today: TODAY });
    const lines = txt.split('\n');
    expect(lines[0]).toBe('# Safe Harbours');
    expect(lines[2].startsWith('> Safe Harbours (Safe Harbours Family Treatment Homes)')).toBe(true);
    expect(headings(txt)).toEqual(['# Safe Harbours', '## Main pages', '## Current openings', '## Resources & articles', '## Optional']);
    expect(txt).toContain(`- [Home](${ORIGIN}/): `);
    expect(txt).toContain(`- [Sitemap](${ORIGIN}/sitemap.xml)`);
    expect(txt.endsWith('\n')).toBe(true);
  });

  it('leaves out a section with nothing in it', () => {
    expect(headings(llmsTxt({ articles: [], jobPages: [], today: TODAY }))).toEqual(['# Safe Harbours', '## Main pages', '## Optional']);
  });

  it('lists every article, in the order given, with its excerpt', () => {
    const txt = llmsTxt({ articles: [article('second', 'Second', 'Why.'), article('first', 'First')], jobPages: [], today: TODAY });
    const list = txt.split('## Resources & articles\n\n')[1].split('\n\n')[0];
    expect(list).toBe(`- [Second](${ORIGIN}/resources/second): Why.\n- [First](${ORIGIN}/resources/first)`);
  });

  it('lists open jobs only: not closed ones, ones hidden from search, or reserved addresses', () => {
    const txt = llmsTxt({
      articles: [],
      jobPages: [jobPage('cyw', {}), jobPage('closed', { closes: '2026-12-01' }), jobPage('hidden', {}, true), jobPage('admin', {})],
      today: TODAY,
    });
    expect(txt).toContain(`- [Child and Youth Worker](${ORIGIN}/careers/cyw): Hamilton, ON`);
    for (const slug of ['closed', 'hidden', 'admin']) expect(txt).not.toContain(`/careers/${slug}`);
  });

  it('keeps every item on one line, whatever the title or excerpt holds', () => {
    const txt = llmsTxt({ articles: [article('x', 'Two\nlines', 'An excerpt\nwith a break\r\nand a tab\t.')], jobPages: [], today: TODAY });
    expect(txt).toContain(`- [Two lines](${ORIGIN}/resources/x): An excerpt with a break and a tab .`);
  });
});

describe('an llms.txt list line', () => {
  it('drops brackets, backticks and a trailing backslash from the name, so the link stays whole', () => {
    expect(llmsItem('A [bracketed] `code` name', 'https://x.ca/a')).toBe('- [A bracketed code name](https://x.ca/a)');
    expect(llmsItem('Ends with a slash \\\\ ', 'https://x.ca/a')).toBe('- [Ends with a slash](https://x.ca/a)');
  });

  it('falls back to the slug, then the address, for an empty name', () => {
    expect(llmsItem('', 'https://x.ca/a', '', 'my-slug')).toBe('- [my-slug](https://x.ca/a)');
    expect(llmsItem('[]', 'https://x.ca/a')).toBe('- [https://x.ca/a](https://x.ca/a)');
  });

  it('caps long text and trims what is left', () => {
    const line = llmsItem(`${'a'.repeat(199)} b`, 'https://x.ca/a', `${'n'.repeat(299)} more`);
    expect(line).toBe(`- [${'a'.repeat(199)}](https://x.ca/a): ${'n'.repeat(299)}`);
  });
});

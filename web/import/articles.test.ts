import { describe, expect, it } from 'vitest';
import { categoryOf, cleanBody, draftSql, plainText, siteLink, summaryOf, toDrafts, uploadPlace, type WpPost } from './articles';

describe('links to the WordPress site', () => {
  it('become paths on this site, without the trailing slash', () => {
    expect(siteLink('https://www.safeharbours.ca/become-a-foster-parent/')).toBe('/become-a-foster-parent');
    expect(siteLink('https://safeharbours.ca/resources/some-article/')).toBe('/resources/some-article');
    expect(siteLink('http://www.safeharbours.ca/')).toBe('/');
    expect(siteLink('https://www.safeharbours.ca')).toBe('/');
    expect(siteLink('https://www.safeharbours.ca/contact-us/#form')).toBe('/contact-us#form');
    expect(siteLink('https://www.safeharbours.ca/wp-content/uploads/2026/05/a.jpg')).toBe('/assets/uploads/2026/05/a.jpg');
  });

  it('leave other sites alone, including look-alike addresses', () => {
    expect(siteLink('https://www.ontario.ca/page/become-foster-parent')).toBe('https://www.ontario.ca/page/become-foster-parent');
    expect(siteLink('https://www.safeharbours.ca.evil.example/x')).toBe('https://www.safeharbours.ca.evil.example/x');
    expect(siteLink('mailto:info@example.org')).toBe('mailto:info@example.org');
  });
});

describe('plain text and summaries', () => {
  it('turns WordPress codes into characters', () => {
    expect(plainText('What is a Children&#8217;s Aid Society &amp; How')).toBe('What is a Children’s Aid Society & How');
    expect(plainText('<p>One <b>two</b>\n three&nbsp;four</p>')).toBe('One two three four');
  });

  it('drops WordPress\'s "[…]" and cuts a long summary at a word', () => {
    expect(summaryOf('<p>Short one. [&hellip;]</p>')).toBe('Short one.');
    const long = `<p>${'word '.repeat(60)}[&hellip;]</p>`;
    const s = summaryOf(long);
    expect(s.length).toBeLessThanOrEqual(123);
    expect(s.endsWith('word...')).toBe(true);
  });
});

describe('the article text', () => {
  it('keeps the words and the allowed formatting, drops pasted styling', () => {
    const html = '<p><b>Bold</b><span style="font-weight: 400;"> plain</span></p><ul><li style="font-weight: 400;" aria-level="1">item</li></ul>';
    expect(cleanBody(html).html).toBe('<p><b>Bold</b> plain</p><ul><li>item</li></ul>');
  });

  it('keeps tables', () => {
    expect(cleanBody('<table><tbody><tr><td><span>A</span></td></tr></tbody></table>').html).toBe('<table><tbody><tr><td>A</td></tr></tbody></table>');
  });

  it('turns links to the WordPress site into links here, and leaves others', () => {
    const out = cleanBody('<p><a href="https://www.safeharbours.ca/resources/x/">x</a> <a href="https://www.ontario.ca/a?b=1&amp;c=2">y</a></p>').html;
    expect(out).toContain('href="/resources/x"');
    expect(out).toContain('href="https://www.ontario.ca/a?b=1&c=2"');
  });

  it('removes scripts and dangerous links, as the editor does', () => {
    const out = cleanBody('<p onclick="x()">a<script>alert(1)</script><a href="javascript:alert(1)">b</a></p>').html;
    expect(out).not.toMatch(/script|onclick|javascript/i);
  });

  it('drops a top heading that repeats the title, and turns any other into a section heading', () => {
    expect(cleanBody('<h1><b>The Title</b></h1><p>a</p>', 'The Title').html).toBe('<p>a</p>');
    expect(cleanBody('<h1>Another</h1><p>a</p>', 'The Title').html).toBe('<h2>Another</h2><p>a</p>');
  });

  it('flattens a call-out box into its heading, text and link, and says so', () => {
    const r = cleanBody('<aside class="blog-callout"><h3 class="x">Ask us</h3><p class="y">Talk to us.</p><div class="blog-callout__links"><a class="button" href="https://www.safeharbours.ca/contact-us/">Ask a question</a></div></aside>');
    expect(r.html).toBe('<h3>Ask us</h3><p>Talk to us.</p><p><a href="/contact-us">Ask a question</a></p>');
    expect(r.warnings.join(' ')).toMatch(/call-out/);
  });

  it('says so when it leaves out a picture inside the text', () => {
    const r = cleanBody('<p>a</p><img src="https://www.safeharbours.ca/wp-content/uploads/2026/05/a.jpg">');
    expect(r.warnings).toHaveLength(1);
    expect(r.html).not.toContain('<img');
  });
});

describe('pictures', () => {
  it('keeps an upload under the same year/month path', () => {
    expect(uploadPlace('https://www.safeharbours.ca/wp-content/uploads/2026/05/foster-parent-ready.jpg')).toEqual({
      file: 'public/assets/uploads/2026/05/foster-parent-ready.jpg',
      url: '/assets/uploads/2026/05/foster-parent-ready.jpg',
    });
  });

  it('refuses a file name it would not be safe to write', () => {
    expect(uploadPlace('https://www.safeharbours.ca/wp-content/uploads/2026/05/..%2F..%2Fx.jpg')).toBeNull();
    expect(uploadPlace('https://www.safeharbours.ca/wp-content/uploads/2026/05/a b.jpg')).toBeNull();
    expect(uploadPlace('https://example.org/a.jpg')).toBeNull();
  });
});

describe('categories', () => {
  const names = new Map([[1, 'Uncategorized'], [6, 'Blog'], [9, 'Resources']]);
  it('uses the first real category, or "Uncategorized" if that is all there is', () => {
    expect(categoryOf([1, 6], names)).toBe('Blog');
    expect(categoryOf([9], names)).toBe('Resources');
    expect(categoryOf([1], names)).toBe('Uncategorized');
    expect(categoryOf([], names)).toBe('');
  });
});

describe('the drafts', () => {
  const post = (slug: string, date: string): WpPost => ({
    slug,
    date,
    title: { rendered: `Title of ${slug}` },
    excerpt: { rendered: '<p>Summary.</p>' },
    content: { rendered: '<p>Text.</p>' },
    categories: [6],
    featured_media: 7,
  });
  const { drafts } = toDrafts(
    [post('older', '2026-03-03T10:00:00'), post('newest', '2026-11-24T12:59:17'), post('middle', '2026-07-08T09:00:00'), post('oldest', '2025-10-21T08:00:00')],
    new Map([[6, 'Blog']]),
    new Map([[7, '/assets/uploads/2026/05/a.jpg']]),
  );

  it('are ordered newest first, and the newest is featured', () => {
    expect(drafts.map((d) => d.slug)).toEqual(['newest', 'middle', 'older', 'oldest']);
    expect(drafts.map((d) => d.indexOrder)).toEqual([1, 2, 3, 4]);
    expect(drafts.map((d) => d.featured)).toEqual([true, false, false, false]);
    expect(drafts[0].date).toBe('2026-11-24');
  });

  it('suggest the three newest other articles as related', () => {
    expect(drafts[0].defaultRelated).toEqual(['middle', 'older', 'oldest']);
    expect(drafts[3].defaultRelated).toEqual(['newest', 'middle', 'older']);
  });

  it('write a draft row only, keeping related articles already chosen', () => {
    const s = draftSql({ ...drafts[0], title: "It's" }, '2026-12-08T00:00:00Z');
    expect(s).toMatch(/^INSERT INTO articles \(/);
    expect(s).toContain("'draft'");
    expect(s).not.toContain("'published',");
    expect(s).toContain("'It''s'");
    expect(s).toContain('ON CONFLICT(slug, state) DO UPDATE SET');
    expect(s).toMatch(/related = excluded\.related/);
    expect(s).toContain("SELECT related FROM articles WHERE slug = 'newest' AND state = 'published'");
  });
});

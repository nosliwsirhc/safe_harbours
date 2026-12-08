import { describe, expect, it } from 'vitest';
import { categoryOf, cleanBody, draftSql, plainText, siteLink, summaryOf, toDrafts, uploadPlace, type ArticleDraft, type WpPost } from './articles';

describe('links to the WordPress site', () => {
  it('become paths on this site, without the trailing slash', () => {
    expect(siteLink('https://www.safeharbours.ca/become-a-foster-parent/')).toBe('/become-a-foster-parent');
    expect(siteLink('https://safeharbours.ca/resources/some-article/')).toBe('/resources/some-article');
    expect(siteLink('http://www.safeharbours.ca/')).toBe('/');
    expect(siteLink('https://www.safeharbours.ca')).toBe('/');
    expect(siteLink('https://www.safeharbours.ca/contact-us/#form')).toBe('/contact-us#form');
    expect(siteLink('https://www.safeharbours.ca/wp-content/uploads/2026/05/a.jpg')).toBe('/assets/uploads/2026/05/a.jpg');
    expect(siteLink('/contact-us/')).toBe('/contact-us');
  });

  it('move an article linked at the site root to /resources', () => {
    const articles = new Set(['can-you-end-a-placement']);
    expect(siteLink('https://www.safeharbours.ca/can-you-end-a-placement/', articles)).toBe('/resources/can-you-end-a-placement');
    expect(siteLink('/can-you-end-a-placement/', articles)).toBe('/resources/can-you-end-a-placement');
    expect(siteLink('/our-story/', articles)).toBe('/our-story');
  });

  it('read a full address on its own, and refuse odd ports and sign-in details', () => {
    expect(siteLink('https:other.example/x')).toBe('https:other.example/x');
    expect(siteLink('https://www.safeharbours.ca:8443/x')).toBe('https://www.safeharbours.ca:8443/x');
    expect(siteLink('https://user:pw@www.safeharbours.ca/x')).toBe('https://user:pw@www.safeharbours.ca/x');
    expect(uploadPlace('https://www.safeharbours.ca:8443/wp-content/uploads/2026/05/a.jpg')).toBeNull();
  });

  it('never turn a link into one that leaves the site', () => {
    // Repeated slashes or a backslash after the host would read as another host.
    expect(siteLink('https://www.safeharbours.ca//evil.example/x')).toBe('/evil.example/x');
    expect(siteLink('https://www.safeharbours.ca/\\evil.example/x')).toBe('/evil.example/x');
    expect(siteLink('https://www.safeharbours.ca/\t/evil.example')).toBe('/evil.example');
  });

  it('leave other sites, other kinds of link and look-alike hosts alone', () => {
    for (const href of ['https://www.ontario.ca/page/become-foster-parent', 'https://www.safeharbours.ca.evil.example/x', 'mailto:info@example.org', '#section', 'relative/path', '//example.org/x']) {
      expect(siteLink(href), href).toBe(href);
    }
  });
});

describe('plain text and summaries', () => {
  it('turns WordPress codes into characters', () => {
    expect(plainText('What is a Children&#8217;s Aid Society &amp; How')).toBe('What is a Children’s Aid Society & How');
    expect(plainText('<p>One <b>two</b>\n three&nbsp;four</p>')).toBe('One two three four');
    expect(plainText('Costs &amp; Support')).toBe('Costs & Support');
  });

  it('makes the card summary from the first 20 words, as the site\'s own are', () => {
    const excerpt = `<p>${Array.from({ length: 56 }, (_, i) => `w${i + 1}`).join(' ')} [&hellip;]</p>`;
    expect(summaryOf(excerpt)).toBe(`${Array.from({ length: 20 }, (_, i) => `w${i + 1}`).join(' ')}...`);
    expect(summaryOf('<p>Short one. [&hellip;]</p>')).toBe('Short one.');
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
    expect(out).toContain('href="https://www.ontario.ca/a?b=1&amp;c=2"');
  });

  it('keeps a link\'s query string exactly, including names that look like HTML codes', () => {
    // Written as WordPress often does, with a bare "&": "&copy" and "&region" are not codes here.
    const out = cleanBody('<p><a href="https://www.example.org/x?a=1&copy=2&region=on">x</a></p>').html;
    expect(out).toContain('href="https://www.example.org/x?a=1&amp;copy=2&amp;region=on"');
  });

  it('cannot turn text that looks like a link back into markup', () => {
    // The text of a code sample, which WordPress leaves with straight quotes.
    for (const html of [
      '<p><code>href="&lt;img src=x onerror=alert(1)&gt;"</code></p>',
      '<p>href="&lt;script&gt;alert(1)&lt;/script&gt;"</p>',
      '<p><a title="x" href="&quot;&gt;&lt;img src=x onerror=alert(1)&gt;">a</a></p>',
      '<p><span title="<a href=\'x\'><b>injected</b>">text</span></p>',
      '<p><a title="a href=\'x\' b href=\'https://evil.example\'" href="/real">ok</a></p>',
      '<p><a title=\'a href="&#39;"><b>injected</b>\' href="/real">ok</a></p>',
    ]) {
      const out = cleanBody(html).html;
      // The words may stay, as escaped text; no tag or attribute may come back.
      expect(out, html).not.toMatch(/<img|<script/i);
      expect(out, html).not.toMatch(/<[^>]*\sonerror\s*=/i);
      expect(out, html).not.toMatch(/<b>injected|evil\.example/);
    }
  });

  it('finds links in any shape WordPress writes them', () => {
    for (const html of [
      '<p><a title="a > b" href="https://www.safeharbours.ca/x/">t</a></p>',
      '<p><a class="btn"href="https://www.safeharbours.ca/x/">t</a></p>',
      '<p><a href=https://www.safeharbours.ca/x/>t</a></p>',
      '<p><a target="_blank" href="https://www.safeharbours.ca/x/">t</a></p>',
      '<p><a rel="noopener noreferrer" target="_blank" href="https://www.safeharbours.ca/x/">t</a></p>',
    ]) {
      expect(cleanBody(html).html, html).toContain('href="/x"');
    }
    // A value holding the text ' href=' is not taken for the link's address.
    const tricky = cleanBody('<p><a rel="x href=" href="https://www.safeharbours.ca/x/">t</a></p>').html;
    expect(tricky).toContain('href="/x"');
    expect(tricky).not.toContain('safeharbours.ca');
  });

  it('removes scripts and dangerous links, as the editor does', () => {
    const out = cleanBody('<p onclick="x()">a<script>alert(1)</script><a href="javascript:alert(1)">b</a></p>').html;
    expect(out).not.toMatch(/script|onclick|javascript/i);
  });

  it('drops a top heading that repeats the title, and turns any other into a section heading', () => {
    expect(cleanBody('<h1><b>The Title</b></h1><p>a</p>', 'The Title').html).toBe('<p>a</p>');
    expect(cleanBody('<h1>the title</h1><p>a</p>', 'The Title').html).toBe('<p>a</p>');
    expect(cleanBody('<h1>Another</h1><p>a</p>', 'The Title').html).toBe('<h2>Another</h2><p>a</p>');
  });

  it('flattens a call-out box into its heading, text and link, and says so', () => {
    const r = cleanBody('<aside class="blog-callout"><h3 class="x">Ask us</h3><p class="y">Talk to us.</p><div class="blog-callout__links"><a class="button" href="https://www.safeharbours.ca/contact-us/">Ask a question</a></div></aside>');
    expect(r.html).toBe('<h3>Ask us</h3><p>Talk to us.</p><p><a href="/contact-us">Ask a question</a></p>');
    expect(r.warnings.join(' ')).toMatch(/call-out/);
  });

  it('removes other wrappers without nesting paragraphs, and says so', () => {
    const r = cleanBody('<div class="wp-block-group"><p>a</p><ul><li>b</li></ul></div>');
    expect(r.html).toBe('<p>a</p><ul><li>b</li></ul>');
    expect(r.warnings.join(' ')).toMatch(/wrapper/);
  });

  it('lists the paths of the links to this site, for checking', () => {
    const r = cleanBody('<p><a href="https://www.safeharbours.ca/old-article/">a</a> <a href="/our-story/#x">b</a> <a href="/resources/x/">c</a> <a href="/known/">d</a> <a href="https://www.ontario.ca/">e</a></p>', '', new Set(['known']));
    expect(r.siteLinks.sort()).toEqual(['/old-article', '/our-story', '/resources/known', '/resources/x'].sort());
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

  it('takes only the live site\'s own uploads, with a plain picture file name', () => {
    for (const url of [
      'https://evil.example/wp-content/uploads/2026/05/a.jpg',
      'http://www.safeharbours.ca/wp-content/uploads/2026/05/a.jpg',
      'https://www.safeharbours.ca/wp-content/uploads/2026/05/..%2F..%2Fx.jpg',
      'https://www.safeharbours.ca/wp-content/uploads/2026/05/a b.jpg',
      'https://www.safeharbours.ca/wp-content/uploads/2026/05/%2e%2e',
      'https://www.safeharbours.ca/wp-content/uploads/2026/05/.hidden.jpg',
      'https://www.safeharbours.ca/wp-content/uploads/2026/05/100%ready.jpg',
      'https://www.safeharbours.ca/wp-content/uploads/2026/05/logo.svg',
      'not a url',
    ]) {
      expect(uploadPlace(url), url).toBeNull();
    }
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
  const post = (slug: string, dateGmt: string): WpPost => ({
    slug,
    date: dateGmt,
    date_gmt: dateGmt,
    title: { rendered: `Title of ${slug}` },
    excerpt: { rendered: '<p>Summary.</p>' },
    content: { rendered: '<p>Text.</p>' },
    categories: [6],
    featured_media: 7,
  });
  const { drafts, warnings } = toDrafts(
    [post('older', '2026-03-03T10:00:00'), post('newest', '2026-11-24T12:59:17'), post('middle', '2026-07-08T09:00:00'), post('oldest', '2025-10-21T08:00:00'), post('Bad/Slug', '2026-12-01T00:00:00')],
    new Map([[6, 'Blog']]),
    new Map([[7, '/assets/uploads/2026/05/a.jpg']]),
  );

  it('are ordered newest first, from 0, and the newest is featured', () => {
    expect(drafts.map((d) => d.slug)).toEqual(['newest', 'middle', 'older', 'oldest']);
    expect(drafts.map((d) => d.indexOrder)).toEqual([0, 1, 2, 3]);
    expect(drafts.map((d) => d.featured)).toEqual([true, false, false, false]);
    expect(drafts[0].date).toBe('2026-11-24');
  });

  it('skip an article whose address this site can\'t serve, and say so', () => {
    expect(warnings.join(' ')).toMatch(/Bad\/Slug/);
  });

  it('suggest the three newest other articles as related', () => {
    expect(drafts[0].defaultRelated).toEqual(['middle', 'older', 'oldest']);
    expect(drafts[3].defaultRelated).toEqual(['newest', 'middle', 'older']);
  });

  it('write a draft row only, keeping related articles already chosen', () => {
    const d: ArticleDraft = { ...drafts[0], title: "It's\u0000" };
    const s = draftSql(d, '2026-12-08T00:00:00Z');
    expect(s).toMatch(/^INSERT INTO articles \(/);
    expect(s).toContain("'draft'");
    expect(s).not.toContain("'published',");
    expect(s).toContain("'It''s'");
    expect(s).not.toContain('\u0000');
    expect(s).toContain('ON CONFLICT(slug, state) DO UPDATE SET');
    expect(s).toMatch(/related = excluded\.related/);
    expect(s).toContain("SELECT related FROM articles WHERE slug = 'newest' AND state = 'published'");
  });
});

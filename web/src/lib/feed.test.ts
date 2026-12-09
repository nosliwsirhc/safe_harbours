import { describe, expect, it } from 'vitest';
import type { Article } from './articles';
import { FEED_MAX_ITEMS, rssFeed } from './feed';

const ORIGIN = 'https://www.safeharbours.ca';

const article = (slug: string, date: string, over: Partial<Article> = {}): Article => ({
  slug,
  title: `Title ${slug}`,
  heroImage: '',
  thumbnail: '',
  excerpt: '',
  author: '',
  date: new Date(date),
  category: '',
  related: [],
  indexOrder: 1,
  featured: false,
  body: '',
  ...over,
});
const links = (xml: string) => [...xml.matchAll(/<item>\s*<title>[^<]*<\/title>\s*<link>([^<]*)<\/link>/g)].map((m) => m[1].replace(`${ORIGIN}/resources/`, ''));

describe('the feed', () => {
  it('is an RSS 2.0 channel for the Resources page', () => {
    const xml = rssFeed([article('a', '2026-03-03T12:00:00Z')]);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"')).toBe(true);
    expect(xml).toContain(`<link>${ORIGIN}/resources</link>`);
    expect(xml).toContain(`<atom:link href="${ORIGIN}/feed" rel="self" type="application/rss+xml" />`);
    expect(xml).toContain(`<guid isPermaLink="true">${ORIGIN}/resources/a</guid>`);
    expect(xml).toContain('<pubDate>Tue, 03 Mar 2026 12:00:00 GMT</pubDate>');
    expect(xml).toContain('<lastBuildDate>Tue, 03 Mar 2026 12:00:00 GMT</lastBuildDate>');
  });

  it('carries only what the Resources page lists, newest first', () => {
    const xml = rssFeed([
      article('old', '2025-01-01'),
      article('hidden', '2024-06-01', { indexOrder: null }), // no list position, not featured: hidden
      article('featured', '2026-05-01', { featured: true, indexOrder: null }), // featured is listed without a position
      article('undated', 'not a date', { indexOrder: 2 }), // no usable date: left out
    ]);
    expect(links(xml)).toEqual(['featured', 'old']);
  });

  it(`stops at ${FEED_MAX_ITEMS} articles`, () => {
    const many = Array.from({ length: FEED_MAX_ITEMS + 5 }, (_, i) => article(`a${i}`, `2026-01-${String(i + 1).padStart(2, '0')}`, { indexOrder: i }));
    expect(links(rssFeed(many))).toHaveLength(FEED_MAX_ITEMS);
  });

  it('escapes text and drops characters XML cannot hold', () => {
    const xml = rssFeed([article('a', '2026-01-01', { title: 'Fish & <chips>', excerpt: `Bell${String.fromCharCode(7)} rang`, category: 'Q&A' })]);
    expect(xml).toContain('<title>Fish &amp; &lt;chips&gt;</title>');
    expect(xml).toContain('<description>Bell rang</description>');
    expect(xml).toContain('<category>Q&amp;A</category>');
  });

  it('is an empty channel when there are no articles', () => {
    const xml = rssFeed([]);
    expect(xml).not.toContain('<item>');
    expect(xml).not.toContain('<lastBuildDate>');
  });
});

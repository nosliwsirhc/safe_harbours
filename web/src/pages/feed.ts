// The resource articles as an RSS 2.0 feed, at /feed as on WordPress, so feed
// readers and anything that followed the old feed keep getting new articles.
// Built live from D1 like the sitemap; listArticles never throws, so at worst
// the feed is empty, never an error. https://www.rssboard.org/rss-specification
import type { APIRoute } from 'astro';
import { escapeUTF8 } from 'entities';
import { site } from '../data/site';
import { listArticles, resourcesListing } from '../lib/articles';

export const prerender = false;

const MAX_ITEMS = 20;

// XML 1.0 cannot hold control characters at all, even escaped.
const CONTROL = new RegExp('[' + String.fromCharCode(0) + '-' + String.fromCharCode(8) + String.fromCharCode(11, 12) + String.fromCharCode(14) + '-' + String.fromCharCode(31) + ']', 'g');
const text = (s: string) => escapeUTF8(s.replace(CONTROL, ''));
const rfc822 = (d: Date) => (Number.isNaN(d.getTime()) ? '' : d.toUTCString());

export const GET: APIRoute = async () => {
  const origin = site.url.replace(/\/$/, '');
  // Only what the Resources page lists: an editor hides an article by leaving its list position blank.
  const { featured, grid } = resourcesListing(await listArticles());
  const articles = [...(featured ? [featured] : []), ...grid]
    .filter((a) => !Number.isNaN(a.date.getTime()))
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, MAX_ITEMS);

  const items = articles.map((a) => {
    const url = `${origin}/resources/${a.slug}`;
    return [
      '    <item>',
      `      <title>${text(a.title)}</title>`,
      `      <link>${text(url)}</link>`,
      `      <guid isPermaLink="true">${text(url)}</guid>`,
      `      <pubDate>${rfc822(a.date)}</pubDate>`,
      a.category ? `      <category>${text(a.category)}</category>` : '',
      a.excerpt ? `      <description>${text(a.excerpt)}</description>` : '',
      '    </item>',
    ]
      .filter(Boolean)
      .join('\n');
  });

  const newest = articles[0] as (typeof articles)[number] | undefined;
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${text(`${site.name} Resources`)}</title>
    <link>${origin}/resources</link>
    <description>${text(`Articles about fostering in Ontario from ${site.name}.`)}</description>
    <language>en-ca</language>
    <atom:link href="${origin}/feed" rel="self" type="application/rss+xml" />
${newest ? `    <lastBuildDate>${rfc822(newest.date)}</lastBuildDate>\n` : ''}${items.join('\n')}
  </channel>
</rss>
`;

  return new Response(body, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      // Readers may cache for an hour; content is live from D1 on a miss.
      'Cache-Control': 'public, max-age=3600',
    },
  });
};

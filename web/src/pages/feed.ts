// The resource articles as an RSS 2.0 feed, at /feed as on WordPress, so feed
// readers and anything that followed the old feed keep getting new articles.
// What it says is in lib/feed.ts; this endpoint reads D1 and answers. Built live
// from D1 like the sitemap; listArticles never throws, so at worst the feed is
// empty, never an error.
import type { APIRoute } from 'astro';
import { listArticles } from '../lib/articles';
import { rssFeed } from '../lib/feed';

export const prerender = false;

export const GET: APIRoute = async () =>
  new Response(rssFeed(await listArticles()), {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      // Readers may cache for an hour; content is live from D1 on a miss.
      'Cache-Control': 'public, max-age=3600',
    },
  });

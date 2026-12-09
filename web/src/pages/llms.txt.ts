// /llms.txt: a plain-text guide to the site for AI agents (format: https://llmstxt.org).
//
// Built live from D1 on request, like sitemap.xml.ts, so it lists every published
// article and open job (agents may keep a copy for up to an hour). It was a hand-written
// file in public/ and fell behind: it named 12 of the 26 articles and no job.
// Every list below degrades to empty on a D1 failure, so this never 500s.
import type { APIRoute } from 'astro';
import { site } from '../data/site';
import { listArticles } from '../lib/articles';
import { todayInOrg } from '../lib/dates';
import { oneLine } from '../lib/form';
import { openings } from '../lib/job-pages';
import { listPublishedJobPages } from '../lib/landing-pages';
import { isReservedSlug } from '../lib/reserved-slugs';

export const prerender = false;

const origin = site.url.replace(/\/$/, '');
const a = site.address;

// The fixed pages, in the order a visitor would want them, each with one line on what it holds.
const MAIN_PAGES: [name: string, path: string, about: string][] = [
  ['Home', '/', 'Become a foster parent in Ontario — training, on-call support, and case management.'],
  ['About Fostering', '/about-fostering', 'What foster care is, trauma-informed care, and common questions.'],
  ['Become a Foster Parent', '/become-a-foster-parent', 'The application process, requirements, and how Safe Harbours supports caregivers.'],
  ['Book an Appointment', '/book-an-appointment', 'Book a time to talk with the team about fostering.'],
  ['Our Story', '/our-story', "The agency's founding, purpose, values, and team."],
  ['Our Impact', '/our-impact', "Stories, numbers, and outcomes from the agency's work."],
  ['Program Description', '/program-description', 'The treatment foster care program model, services, and staffing.'],
  ['Complaints', '/program-description/complaints', 'The complaints policy and process.'],
  ['Careers', '/careers', 'Working at Safe Harbours and current openings.'],
  ['Resources', '/resources', 'Guides and articles on fostering in Ontario.'],
  ['Contact Us', '/contact-us', 'Phone, email, address, and a contact form.'],
];

/**
 * One markdown list line. Brackets and backticks in the name would break the link
 * text, and a trailing backslash would escape its closing bracket, so they go.
 */
function item(name: string, url: string, about = '', fallback = ''): string {
  const clean = (v: string) => oneLine(v, 200).replace(/[[\]`]/g, '').trim().replace(/\\+$/, '').trim();
  const text = clean(name) || clean(fallback) || url;
  const note = oneLine(about, 300).trim();
  return `- [${text}](${url})${note ? `: ${note}` : ''}`;
}

export const GET: APIRoute = async () => {
  const [articles, jobPages] = await Promise.all([listArticles(), listPublishedJobPages()]);
  // As in the sitemap: a job page hidden from search engines stays out of this list too.
  const jobs = openings(jobPages.filter((p) => !p.noindex && !isReservedSlug(p.slug)), todayInOrg());

  const lines = [
    `# ${site.name}`,
    '',
    `> ${site.name} (${site.legalName}) is an Ontario treatment foster care agency based in ${a.city}. We recruit, train, and support foster parents — with on-call support, a dedicated case management team, and a staff-supported model (Child and Youth Workers and a child psychologist) for children with complex needs.`,
    '',
    `Contact: phone ${site.phone} · email ${site.email} · ${a.street}, 1st Floor, ${a.city}, ${a.region}, ${a.postal}. Serving ${a.region}, Canada.`,
    '',
    '## Main pages',
    '',
    ...MAIN_PAGES.map(([name, path, about]) => item(name, path === '/' ? `${origin}/` : `${origin}${path}`, about)),
  ];
  if (jobs.length > 0) {
    lines.push('', '## Current openings', '', ...jobs.map((j) => item(j.title, `${origin}/careers/${encodeURIComponent(j.slug)}`, j.location, j.slug)));
  }
  if (articles.length > 0) {
    lines.push('', '## Resources & articles', '', ...articles.map((x) => item(x.title, `${origin}/resources/${encodeURIComponent(x.slug)}`, x.excerpt, x.slug)));
  }
  lines.push(
    '',
    '## Optional',
    '',
    item('Privacy Policy', `${origin}/privacy-policy`),
    item('Terms & Conditions', `${origin}/terms-conditions`),
    item('Sitemap', `${origin}/sitemap.xml`),
    '',
  );

  return new Response(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      // Same as the sitemap: agents may cache for an hour; content is live from D1 on a miss.
      'Cache-Control': 'public, max-age=3600',
    },
  });
};

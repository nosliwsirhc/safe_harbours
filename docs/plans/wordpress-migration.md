# Moving the site off WordPress

Status: **done; live since 2026-12-09.** www.safeharbours.ca serves the site in
this repository (see "Go-live" below). WordPress stays at WP Engine, unused, as the
way back until it is retired. This plan is how the site took over everything
WordPress did.

## What the owner asked for

Everything the WordPress site does today, done by the new site, with enquiries
going into FileDrop instead of Zapier.

## What WordPress has that this site lacked (8 December 2026)

From a signed-in inventory of WordPress and a page-by-page comparison of the two
public sites.

- **Articles:** 26 on WordPress, 12 here. 14 are missing (all published July to
  November 2026) and 2 shared ones were rewritten on WordPress. The agency keeps
  publishing there.
- **A job page with an application form** (five steps, résumé upload).
- **Foster-parent enquiry:** three steps with four yes/no screening questions and
  the city. Here: one step with the city, no screening questions.
- **Stored form entries**, and a copy of contact and foster-parent entries sent to
  Zapier.
- **A newer article layout:** author and reading time under the title, a
  "Contents" list.
- **Tracking:** two Tag Manager containers, Analytics, Google Ads and a Trade
  Desk pixel.
- **Smaller things:** a feed of new articles, a designed "page not found" page,
  14 pictures.

Addresses: WordPress addresses end in a slash. The built site forwards them
(`/our-story/` to `/our-story`), and old picture addresses to the new picture
folder; both were checked on a built copy. Only the local test server
(`astro dev`) answers them "not found".

## The plan

```mermaid
flowchart LR
  subgraph Content["1. Content: once, then again just before go-live"]
    WP[(WordPress, live)] --> IMP[Import tool reads the public pages]
    IMP --> DB[(This site's database, as drafts)]
    DB --> ED[Owner or agency checks and publishes]
  end
  subgraph Forms["2. Forms: every day"]
    V[Visitor] --> SC[Spam check]
    SC --> EM[Email to the team]
    SC --> FD[(FileDrop: a copy, off until its connection code is set)]
    SC --> NL[(Resend contact list: newsletter)]
  end
  subgraph Addresses["3. Old addresses"]
    OLD[Old link or search result] --> FWD[Forwarded automatically, or by a short redirect list]
  end
  subgraph Golive["4. Go-live"]
    D1[Turn deploys on] --> D2[Sign-in and keys] --> D3[Final import] --> D4[Point the domain] --> D5[WordPress kept as the way back]
  end
```

The website keeps no copy of a form entry. An enquiry goes out by email, which
stays as the safety net, and as a post to FileDrop.

### FileDrop

The hand-off rules are written down in FileDrop's own plan for website
enquiries. Each website that posts to it sends its own connection code, which an
administrator makes in FileDrop's Settings › Website Connections; the code decides
whose enquiry it is (until 2026-12-10 it was a signing key). The post stays off
until the code is set as the Worker secret `FILEDROP_CONNECTION_CODE`. FileDrop, not this site, imports the old
WordPress entries.

## The owner's decisions

All on 2026-12-08, in his words or as the option he chose.

| Question | Decision |
|---|---|
| Where form enquiries go | "we should have a webhook in FileDrop so that we are able to ingest these foster parent inquiries". He added that the webhook must tell this site's enquiries apart from another site's. |
| Job applications | "I want to have a whole section in FileDrop where we can have like a lightweight candidate thing. So we can mark down if we accept or reject them and if we are going to like interview them. So just something lightweight with some moderately built lifecycle stuff. Okay, and this should go on the HR part for the employee applicants and then potential foster candidates in the foster parents list." |
| The SharePoint job board | "Oh yeah, we don't have the SharePoint job board anymore." Its code is removed: "Yes, remove the code". |
| The careers page | "Hand-written pages now, Indeed later": job pages written in the editing console, each with the application form. Indeed has no official widget; its developer access is free but needs an approved partner application, which the owner may make. |
| Foster-parent screening questions | "Accept, and pass the answers on". Nobody is turned away by the form; the answers go in the email and to FileDrop. |
| Job application screening (diploma, experience) | "Accept, pass the answers on". |
| How a job page is made | "Yes, campaign page + section": a job page is a campaign page with a "Job details and application form" section. No new table. It lives at `/careers/<address>` and lists itself under Current Openings while it is open. |
| The job form before FileDrop is ready | "Form hidden until FileDrop": until FileDrop's key and address are set on the Worker, a job page says to email a résumé instead. |
| Cookie notice | "Keep the notice: ask first". Tracking starts only after a visitor accepts. (WordPress shows no notice.) Note for step 6: Tag Manager itself loads before consent, with Google's consent mode set to "denied"; a tag that is not Google's (the Trade Desk pixel) must be set in Tag Manager to fire only on the site's `consent_granted` event. |
| Deploys | "Leave deploys off for now". |

Stated to the owner as what would be done unless he said otherwise, with no
objection: bring over the newer article layout, a feed and a designed "page not
found" page; keep WordPress's article categories; use the Instagram link from the
live site; keep the Our Impact page and the extra privacy-policy section that
only this site has; put the Google Ads and Trade Desk tags inside Tag Manager
instead of adding settings for them (the pixel settings the site already has,
for Meta, TikTok, LinkedIn and Google Ads, stay as they are, empty unless
someone fills them in); add no database tables without asking him first.

## Left out on purpose

- **History of earlier versions and scheduled publishing.** WordPress has both;
  the editing console has neither. Left out until someone misses them.
- **A content security policy.** Its own piece of work.
- **An Indeed widget.** Only if Indeed approves partner access.

## Order of work

One pull request each.

1. Remove the SharePoint job code; record this plan. *(#62, merged)*
2. The redirect screen's input checks (issue #61). *(#63, merged)*
3. The article import (`web/import/`, see `web/db/README.md`). The pages'
   small wording differences are made by hand in the editing console. *(#64, merged)*
4. Forms: the screening questions, and the copy to FileDrop (off until the
   owner sets FileDrop's key on the Worker). *(#65, merged)*
5. *(#66, merged)* Job pages and the application form, following FileDrop's rules for a job
   application and its résumé (its plan for job applicants, section 11): HR
   gets an email with the résumé attached (`HR_TO`, until it is set the enquiry
   mailbox); FileDrop gets the application with the job it was for (`job`,
   added to FileDrop's §11 on 2026-12-08), then the résumé at the one-time
   address it answers with. The form shows only once `FILEDROP_JOB_APPLICATIONS`
   is `on` as well as FileDrop's key and address, because FileDrop takes job
   applications only after its candidates work ships; until then a job page says
   to email a résumé. The WordPress job page comes over as an unpublished
   job page at the same address (`web/db/seed-job-pages.sql`), for the owner to
   check and publish.
6. The article layout, the feed and the "page not found" page, as WordPress
   now has them:
   - an article shows its author and reading time under the title (worked out
     at about 200 words a minute; WordPress shows a number typed in by hand,
     9 minutes on all but one article), and a "Contents" list of its section
     headings beside the text. The theme stylesheet's article rules were
     synced from the live theme;
   - `/feed` lists the 20 newest articles (RSS 2.0), linked from every page;
   - an address that leads nowhere shows a "page not found" page with a way
     home; a bot probing for files (`/wp-login.php`, `/.env`) or system paths
     gets a plain answer, so the probes cost no database read;
   - the footer's Instagram link is the live site's.

   Tracking needs no code: the Google Ads and Trade Desk tags go inside Tag
   Manager (decided above), set up there at go-live (step 7).
7. *(done 2026-12-09, see "Go-live" below)* The go-live checklist: deploys on,
   Cloudflare Access for editors, the spam-check keys, the tag ids, the final
   import, the domain. The deployed `redirects` table was empty, so nothing
   needed re-entering. `FILEDROP_JOB_APPLICATIONS=on` was set on 2026-12-09, once
   FileDrop's job applicants were live; `HR_TO` stays unset (applications go to
   the enquiry mailbox).

## Redirects added at go-live

All of these are in the deployed `redirects` table since 2026-12-09.

Old addresses that must keep working. The owner chose redirects on the new site
over editing WordPress (2026-12-08, "Redirects on the new site"). The article
import lists any new ones it meets in its warnings.

| Old address | New address | Why |
|---|---|---|
| `/best-childrens-foster-agencies-in-hamilton` | `/resources/4-best-childrens-foster-agencies-in-hamilton` | An earlier address of the article, still linked from "How to Choose a Foster Agency" |
| `/best-childrens-foster-agencies-in-mississauga` | `/resources/5-best-childrens-foster-agencies-in-mississauga` | The same |
| `/does-fostering-a-child-end-in-adoption` | `/resources/does-fostering-a-child-lead-to-adoption` | An earlier address, linked from "Is it Possible to Adopt Your Foster Child?" |
| `/how-do-you-become-a-foster-parent-in-ontario` | `/resources/how-do-you-become-a-foster-parent-in-ontario-a-step-by-step-guide` | The same |

The comparison of the live site with this one (8 December 2026) also found
addresses that WordPress answers and this site won't: its category and author
pages, its feed and its sitemap files. The category and author pages go to
`/resources`, the sitemap files to `/sitemap.xml`; the feed keeps its address
(`/feed`, step 6) and the job page keeps its address (step 5).

Added with them: `/resources/category/blog`, `/resources/category/resources`,
`/resources/category/uncategorized` and `/resources/author/safe-harbours` go to
`/resources`; `/sitemap_index.xml`, `/post-sitemap.xml`, `/page-sitemap.xml`,
`/category-sitemap.xml`, `/author-sitemap.xml` and `/wp-sitemap.xml` go to
`/sitemap.xml`. Every address in WordPress's sitemaps (26 articles, 13 pages, the
job page, the category and author pages) was checked against the new site after
the switch, and each one lands on a working page.

## Go-live (2026-12-09)

**The owner's decisions**, in his words or as the option he chose:

| Question | Decision |
|---|---|
| How to go live | "Yes, test address first": the site ran at the test address `new.safeharbours.ca` before www moved. |
| Keys | "Private cards, you set them": each key was entered in a private prompt and set straight into Cloudflare, GitHub or AWS, never shown in chat. |
| WordPress afterwards | Kept at WP Engine for "30 days" after the switch, as the way back. |
| Tracking | "We don't use the marketing agency anymore, so I don't want to use their tags." The site loads the Google Analytics 4 tag directly, only after a visitor accepts. There is no Tag Manager and no Trade Desk pixel, which replaces the Tag Manager plan in step 6. |
| Content | "Yes, reload with today's content". All 26 imported articles are published ("Publish them all"), and so is the job page. |
| Enquiries | "All to" the recruitment mailbox (`CONTACT_TO`). |
| Editors | Two: the owner and one staff member, signing in with "Code by email" through Cloudflare Access. |
| FileDrop | "Now, before the switch". The key was written into FileDrop's AWS on his word ("Yes, write it now"), and FileDrop's #5089 switched it on in production. |
| Privacy | "Connect now; finish it alongside", and the updated privacy policy was published with the FileDrop connection ("Publish it with FileDrop"). The policy now has "Forms on This Website" and "Services We Use" sections instead of WordPress's plugin sections. FileDrop's privacy assessment for enquiries is still for its privacy lead to finish. |
| The switch | "Switch once FileDrop works". |

The night of the switch he also said: "if you have a question and you have a
recommendation, go with your recommendation after consulting Gemini Neon and Muse
Wonderful". One decision came up under that rule. An older Access app from June
still covered www's `/admin`, and it let in a former agency's whole domain.
Both models recommended deleting it and putting www's `/admin` and `/api/admin`
on the editors' app, and that is what was done. The site refuses the admin
without that app's sign-in.

**What the switch was:**

1. A Worker route, `www.safeharbours.ca/*` to `safe-harbours-web`. It is set in
   Cloudflare, not in `wrangler.jsonc`, like the test address's custom domain.
   A deploy leaves both alone.
2. The `www` CNAME (to WP Engine) switched to proxied, so the route takes effect.
   Before the switch, `www` and the bare domain went straight to WP Engine,
   past Cloudflare.
3. The editors' Access app gained `www.safeharbours.ca/admin` and
   `www.safeharbours.ca/api/admin`.

**The way back while WordPress is kept:** delete the Worker route. `www` then
reaches WordPress through Cloudflare. The zone's HTTPS is strict, and WP
Engine serves a valid certificate for `www`.

**Checked after the switch:**
- `www` serves this site, with no WordPress theme in the page;
- every old address lands on a working page;
- the feed and sitemap answer;
- `/admin` and `/api/admin` ask for the editors' sign-in;
- the Worker's logs show no errors;
- FileDrop accepted a signed test enquiry made with the website's key (201). The spam check rightly stops an automated browser, so the contact form itself waits for a person to try it.
- Editor sign-in on `www.safeharbours.ca/admin` works (owner, 2026-12-09: "Admin works").

**After the switch (2026-12-09):**
- The footer's credit and link to the former agency are removed (owner: "Remove it").
- **Job applications** are on. FileDrop's Releases thread confirmed that production
  takes job applicants and résumés, so the Worker setting `FILEDROP_JOB_APPLICATIONS`
  is `on`. The form shows on each published job page. `HR_TO` is unset, so
  applications go to the enquiry mailbox. Nobody checked the flow by hand on
  FileDrop's staging, so the first test application is the end-to-end check.
- **The bare address** `safeharbours.ca` now redirects in Cloudflare. The owner
  added the redirect rule in the dashboard ("You do it in the dashboard"), because
  the deploy key can't manage redirect rules: wildcard `http*://safeharbours.ca/*`
  to `https://www.safeharbours.ca/${2}`, 301, keeping the query string.
  - The bare address's two A records (to WP Engine's addresses) were replaced
    by one proxied CNAME to `wp.wpenginepowered.com`, the same as `www`. WP Engine
    runs its own Cloudflare setup for custom domains, and only a CNAME makes
    Cloudflare apply this zone's rules first. With proxied A records the rule
    was skipped, and WP Engine answered with its own redirect to `http://www`.
    Cloudflare's guide: "Since O2O is based on CNAME, it does not apply when an
    A record is used" (developers.cloudflare.com, Cloudflare for SaaS, "How it works").
  - Checked: http and https, the bare root and paths with a query, all go to
    `https://www.safeharbours.ca/...` in one step. The mail records are unchanged.
  - The way back: put back the two A records, `141.193.213.10` and
    `141.193.213.11`, not proxied. WP Engine then redirects the bare address
    as before.

**Still to do:**
- Google Search Console: submit `/sitemap.xml` for the new site.
- Retire WordPress at WP Engine 30 days after the switch (about 2027-01-08).
  Both `www` and the bare address are answered by Cloudflare, by the Worker and by
  the redirect rule, so neither needs WP Engine. Check both again after the site
  is removed there.
- FileDrop's Recruitment role for whoever handles enquiries (the owner gives it).
- A first test job application with a résumé, then check it in FileDrop.

## To do outside this repository

- **Delete the deployed `jobs-sync` Worker in Cloudflare.** Removing its code here
  does not stop the copy already deployed, which still runs on its timer.
- The database may still hold the job board's `postings` and `sync_meta` tables.
  Nothing on the site reads them, but the deployed `jobs-sync` Worker still
  writes them on its timer: delete the Worker first. Dropping the tables needs
  the owner's sign-off.

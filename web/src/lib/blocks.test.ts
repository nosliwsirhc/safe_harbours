import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BLOCK_KINDS, BLOCK_SPECS, cleanBlocks, storedValues, type BlockSpec, type FieldSpec, type KindAndBody } from './blocks';

const web = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const read = (path: string) => readFileSync(web(path), 'utf8');
const specs: Record<string, BlockSpec> = BLOCK_SPECS;

/** Every page's sections as the seed files store them: { page: [{ kind, body }] }. */
function seededPages(): Record<string, KindAndBody[]> {
  const row = /^INSERT INTO content_blocks \(page,slot,kind,body,position,state,updated_at\) VALUES \('([^']+)','[^']+','([^']+)','(.*)',\d+,'[a-z]+','[^']*'\);$/;
  const pages: Record<string, KindAndBody[]> = {};
  for (const file of readdirSync(web('db')).filter((f) => /^seed-.*\.sql$/.test(f))) {
    for (const line of read(`db/${file}`).split('\n')) {
      const m = row.exec(line);
      if (m) (pages[m[1]] ??= []).push({ kind: m[2], body: m[3].replaceAll("''", "'") });
    }
  }
  return pages;
}

/** What the editor sends back for a section nobody touched: the same values, re-serialised. */
const asEditorSends = (b: KindAndBody): KindAndBody => ({ kind: b.kind, body: JSON.stringify(JSON.parse(b.body)) });

function clean(blocks: KindAndBody[], stored: KindAndBody[] = []) {
  const result = cleanBlocks(blocks, storedValues(stored));
  if (!result.ok) throw new Error(result.error);
  return result.blocks.map((b) => JSON.parse(b.body) as Record<string, unknown>);
}

describe('the one list of section types', () => {
  it('has a renderer for every section type', () => {
    const renderer = read('src/components/BlockRenderer.astro');
    for (const kind of BLOCK_KINDS) expect(renderer, `BlockRenderer.astro does not render "${kind}"`).toContain(`block.kind === '${kind}'`);
  });

  it('is the only list: the editor script carries no copy of its own', () => {
    const composer = read('public/assets/composer.js');
    expect(composer).toContain('const SPECS = CFG.specs');
    expect(composer).not.toMatch(/const (SPECS|DEFAULTS) = \{\n/);
  });

  it('uses only field kinds the editor script can draw', () => {
    const composer = read('public/assets/composer.js');
    const kinds = new Set<string>();
    const collect = (fields: FieldSpec[]) => {
      for (const f of fields) {
        kinds.add(f.t);
        if (f.item) collect(f.item);
      }
    };
    for (const spec of Object.values(specs)) collect(spec.fields);
    for (const t of kinds) expect(composer, `composer.js cannot draw a "${t}" field`).toContain(`f.t === '${t}'`);
  });

  it('gives every section type starting values for each of its fields', () => {
    for (const [kind, spec] of Object.entries(specs)) {
      for (const f of spec.fields) expect(Object.hasOwn(spec.defaults, f.n), `${kind}.${f.n} has no starting value`).toBe(true);
    }
  });

  it('no longer seeds any custom (locked) section', () => {
    const kinds = Object.values(seededPages()).flat().map((b) => b.kind);
    expect(kinds).not.toContain('richSection');
    for (const kind of kinds) expect(BLOCK_KINDS as string[]).toContain(kind);
  });
});

describe('saving a page', () => {
  const pages = seededPages();

  it('finds the seeded pages', () => {
    expect(Object.keys(pages).length).toBeGreaterThanOrEqual(12);
  });

  // The bug this replaces: re-saving a page with nothing changed stripped its
  // links and left the privacy policy unreadable.
  it.each(Object.keys(pages))('leaves %s exactly as stored when nothing changed', (page) => {
    const stored = pages[page];
    const saved = clean(stored.map(asEditorSends), stored);
    expect(saved).toEqual(stored.map((b) => JSON.parse(b.body) as unknown));
  });

  it('keeps the privacy policy links through a save', () => {
    const stored = pages['privacy-policy'];
    const [saved] = clean(stored.map(asEditorSends), stored);
    expect(String(saved.body).match(/<a [^>]*href="[^"]+"/g)?.length).toBeGreaterThanOrEqual(5);
  });

  it('cleans only the field an editor changed', () => {
    const stored: KindAndBody[] = [
      { kind: 'banner', body: JSON.stringify({ heading: 'What is Foster Care?', body: '<p class="lead">Kept <span style="color:red">as stored</span></p>', shorten: true }) },
    ];
    const edited = [
      { kind: 'banner', body: JSON.stringify({ heading: 'New <b>heading</b>', body: '<p class="lead">Kept <span style="color:red">as stored</span></p>', shorten: true }) },
    ];
    const [saved] = clean(edited, stored);
    expect(saved.heading).toBe('New heading');
    expect(saved.body).toBe('<p class="lead">Kept <span style="color:red">as stored</span></p>');
  });

  it('cleans changed formatted text but keeps its links', () => {
    const [saved] = clean([{ kind: 'text', body: JSON.stringify({ html: '<p onclick="x()">Hi <a href="/become-a-foster-parent/" rel="noreferrer">there</a><script>alert(1)</script></p>' }) }]);
    expect(saved.html).toBe('<p>Hi <a href="/become-a-foster-parent/" rel="noreferrer">there</a></p>');
  });

  it('does not store markup sent in place of text', () => {
    // A hand-built request: a number where text belongs, script in a rich field.
    const [saved] = clean([{ kind: 'hero', body: JSON.stringify({ heading: 1, intro: '<img src=x onerror=alert(1)>', lead: '<i>hello</i>' }) }]);
    expect(saved.heading).toBe('');
    expect(saved.lead).toBe('hello');
    expect(String(saved.intro)).not.toContain('onerror');
    expect(String(saved.intro)).not.toContain('<img');
  });

  it('keeps a layout setting only while it matches what is stored', () => {
    const stored: KindAndBody[] = [{ kind: 'hero', body: JSON.stringify({ lead: '', heading: 'About', intro: '<p>x</p>', bg: "url('/assets/hero.jpg')", variant: 'landing' }) }];
    const [same] = clean(stored.map(asEditorSends), stored);
    expect(same.bg).toBe("url('/assets/hero.jpg')");
    expect(same.variant).toBe('landing');

    const tampered = [{ kind: 'hero', body: JSON.stringify({ lead: '', heading: 'About', intro: '<p>x</p>', bg: 'url(https://evil.example/x)', variant: 'x" onmouseover="y', extra: '<script>' }) }];
    const [dropped] = clean(tampered, stored);
    expect(dropped).not.toHaveProperty('bg');
    expect(dropped).not.toHaveProperty('variant');
    expect(dropped).not.toHaveProperty('extra');
  });

  it('accepts a newly added section with its starting values', () => {
    const fresh = BLOCK_KINDS.filter((k) => !specs[k].locked).map((kind) => ({ kind, body: JSON.stringify(specs[kind].defaults) }));
    const saved = clean(fresh);
    saved.forEach((body, i) => {
      expect(Object.keys(body).sort(), fresh[i].kind).toEqual(Object.keys(specs[fresh[i].kind].defaults).sort());
    });
  });

  it('keeps untouched items when a list is reordered or grows', () => {
    const stored: KindAndBody[] = [
      { kind: 'faqs', body: JSON.stringify({ heading: 'FAQ', items: [{ q: 'One?', a: '<p class="x">1</p>' }, { q: 'Two?', a: '<p class="y">2</p>' }] }) },
    ];
    const edited = [
      { kind: 'faqs', body: JSON.stringify({ heading: 'FAQ', items: [{ q: 'Two?', a: '<p class="y">2</p>' }, { q: 'One?', a: '<p class="x">1</p>' }, { q: 'New?', a: '<p class="z">3</p>' }] }) },
    ];
    const [saved] = clean(edited, stored);
    expect(saved.items).toEqual([
      { q: 'Two?', a: '<p class="y">2</p>' },
      { q: 'One?', a: '<p class="x">1</p>' },
      { q: 'New?', a: '<p>3</p>' },
    ]);
  });

  it('checks choices, switches, links, pictures and backgrounds', () => {
    const [cards] = clean([{ kind: 'valueCards', body: JSON.stringify({ heading: 'V', cards: [{ img: { jpg: '/media/uploads/a-800.jpg', webpset: '/media/uploads/a-400.webp 400w, /media/uploads/a-800.webp 800w', w: 800, h: 600, onload: 'x()' }, title: 'T', text: '<p>t</p>', style: 'neon' }, { img: { jpg: 'javascript:alert(1)' }, title: 'U', text: '', style: 'pink' }] }) }]);
    expect(cards.cards).toEqual([
      { img: { jpg: '/media/uploads/a-800.jpg', webpset: '/media/uploads/a-400.webp 400w, /media/uploads/a-800.webp 800w', w: 800, h: 600 }, title: 'T', text: '<p>t</p>', style: 'navy' },
      { img: {}, title: 'U', text: '', style: 'pink' },
    ]);

    const [cta] = clean([{ kind: 'cta', body: JSON.stringify({ heading: 'H', body: '', label: 'Go', href: 'javascript:alert(1)' }) }]);
    expect(cta.href).toBe('');
    const [ok] = clean([{ kind: 'cta', body: JSON.stringify({ heading: 'H', body: '', label: 'Go', href: '/contact-us' }) }]);
    expect(ok.href).toBe('/contact-us');

    const [team] = clean([{ kind: 'team', body: JSON.stringify({ heading: 'T', members: [{ bg: "url('/media/uploads/p-800.jpg')", name: 'A', role: 'B' }, { bg: 'url(x);} body{display:none', name: 'C', role: 'D' }], label: '', href: '' }) }]);
    expect(team.members).toEqual([
      { bg: "url('/media/uploads/p-800.jpg')", name: 'A', role: 'B' },
      { bg: '', name: 'C', role: 'D' },
    ]);

    const [banner] = clean([{ kind: 'banner', body: JSON.stringify({ heading: 'H', body: '', shorten: 'yes' }) }]);
    expect(banner.shorten).toBe(false);
  });

  it('refuses a save it cannot read, instead of storing it', () => {
    const none = storedValues([]);
    expect(cleanBlocks('nope', none).ok).toBe(false);
    expect(cleanBlocks([{ kind: 'hero', body: '{not json' }], none).ok).toBe(false);
    expect(cleanBlocks([{ kind: 'hero', body: '[]' }], none).ok).toBe(false);
    expect(cleanBlocks([{ kind: 'madeUp', body: '{}' }], none).ok).toBe(false);
    expect(cleanBlocks([{ kind: 'hero' }], none).ok).toBe(false);
    expect(cleanBlocks([null], none).ok).toBe(false);
  });

  it('keeps an older custom section untouched and accepts nothing new in one', () => {
    const stored: KindAndBody[] = [{ kind: 'richSection', body: JSON.stringify({ sectionClass: 'banner', body: '<div class="grid-x"><svg></svg></div>' }) }];
    const [same] = clean(stored.map(asEditorSends), stored);
    expect(same).toEqual({ sectionClass: 'banner', body: '<div class="grid-x"><svg></svg></div>' });
    const [changed] = clean([{ kind: 'richSection', body: JSON.stringify({ sectionClass: 'banner', body: '<script>alert(1)</script>' }) }], stored);
    expect(changed).toEqual({ sectionClass: 'banner' });
  });
});

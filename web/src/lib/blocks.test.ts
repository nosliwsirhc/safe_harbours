import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BLOCK_KINDS, BLOCK_SPECS, cleanBlocks, formEmptyValue, specsForEditor, storedValues, type BlockSpec, type FieldSpec, type KindAndBody } from './blocks';

const web = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const read = (path: string) => readFileSync(web(path), 'utf8');
const specs: Record<string, BlockSpec> = BLOCK_SPECS;

/** Every page's sections as the seed files store them: { page: [{ kind, body }] }. */
function seededPages(): Record<string, KindAndBody[]> {
  // [\s\S], not ".": some stored text holds a U+2028 line separator, which "." does not match.
  const row = /^INSERT INTO content_blocks \(page,slot,kind,body,position,state,updated_at\) VALUES \('([^']+)','[^']+','([^']+)','([\s\S]*)',\d+,'[a-z]+','[^']*'\);$/;
  const pages: Record<string, KindAndBody[]> = {};
  for (const file of readdirSync(web('db')).filter((f) => /^seed-.*\.sql$/.test(f))) {
    for (const line of read(`db/${file}`).split('\n')) {
      const m = row.exec(line);
      if (m) (pages[m[1]] ??= []).push({ kind: m[2], body: m[3].replaceAll("''", "'") });
      // A seeded section this reader cannot parse would silently drop out of every test below.
      else if (line.startsWith('INSERT INTO content_blocks')) throw new Error(`${file}: could not read a seed row: ${line.slice(0, 120)}`);
    }
  }
  return pages;
}

/**
 * What an editor form sends back for a section nobody touched. A form can only
 * send what it shows, so every field of the type is present: stored values as
 * they are, and a field the section never had as the form's empty state. This is
 * the worst case; composer.js now leaves untouched missing fields out, but the
 * server must not depend on that.
 */
function asEditorSends(b: KindAndBody): KindAndBody {
  const fill = (fields: FieldSpec[], data: Record<string, unknown>): Record<string, unknown> => {
    const out: Record<string, unknown> = { ...data };
    for (const f of fields) {
      if (!Object.hasOwn(out, f.n)) out[f.n] = formEmptyValue(f);
      else if (f.t === 'repeater' && Array.isArray(out[f.n])) out[f.n] = (out[f.n] as Record<string, unknown>[]).map((item) => fill(f.item ?? [], item));
    }
    return out;
  };
  return { kind: b.kind, body: JSON.stringify(fill(specs[b.kind].fields, JSON.parse(b.body) as Record<string, unknown>)) };
}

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

  // Found in review: Our Story's banner stored no "narrow band" value, the form
  // showed that as an unticked switch, and a save turned the missing value
  // (rendered narrow) into an explicit "wide".
  it('leaves a field missing when the form only sent its empty state', () => {
    const stored: KindAndBody[] = [{ kind: 'banner', body: JSON.stringify({ heading: 'Our Purpose', body: '<p>x</p>' }) }];
    const [untouched] = clean([{ kind: 'banner', body: JSON.stringify({ heading: 'Our Purpose', body: '<p>x</p>', shorten: false }) }], stored);
    expect(untouched).toEqual({ heading: 'Our Purpose', body: '<p>x</p>' });
    const [chosen] = clean([{ kind: 'banner', body: JSON.stringify({ heading: 'Our Purpose', body: '<p>x</p>', shorten: true }) }], stored);
    expect(chosen.shorten).toBe(true);
  });

  // An unticked switch is a choice once the field has had a value anywhere on
  // the page: in the draft, or in another section of the same type.
  it('keeps an untick when the draft already stored a value for the field', () => {
    const published = { kind: 'banner', body: JSON.stringify({ heading: 'Our Purpose', body: '<p>x</p>' }) };
    const draft = { kind: 'banner', body: JSON.stringify({ heading: 'Our Purpose', body: '<p>x</p>', shorten: true }) };
    const [saved] = clean([{ kind: 'banner', body: JSON.stringify({ heading: 'Our Purpose', body: '<p>x</p>', shorten: false }) }], [draft, published]);
    expect(saved.shorten).toBe(false);
  });

  it('keeps an untick when another section of the type stores the field', () => {
    const stored: KindAndBody[] = [
      { kind: 'banner', body: JSON.stringify({ heading: 'One', body: '<p>1</p>', shorten: true }) },
      { kind: 'banner', body: JSON.stringify({ heading: 'Two', body: '<p>2</p>' }) },
    ];
    const edited = [
      { kind: 'banner', body: JSON.stringify({ heading: 'One', body: '<p>1</p>', shorten: false }) },
      { kind: 'banner', body: JSON.stringify({ heading: 'Two', body: '<p>2</p>' }) },
    ];
    const saved = clean(edited, stored);
    expect(saved[0].shorten).toBe(false);
    expect(saved[1]).not.toHaveProperty('shorten');
  });

  it('hands the editor script each field with the form\'s empty state for it', () => {
    const forEditor = specsForEditor();
    const check = (plain: FieldSpec[], sent: (FieldSpec & { empty?: unknown })[]) => {
      plain.forEach((f, i) => {
        expect(sent[i].empty, f.n).toEqual(formEmptyValue(f));
        if (f.item) check(f.item, sent[i].item ?? []);
      });
    };
    for (const [kind, spec] of Object.entries(specs)) check(spec.fields, forEditor[kind].fields);
    expect(read('public/assets/composer.js')).toContain('f.empty');
  });

  it('keeps an explicitly stored empty value', () => {
    const stored: KindAndBody[] = [{ kind: 'banner', body: JSON.stringify({ heading: '', body: '<p>x</p>', shorten: false }) }];
    const [saved] = clean(stored.map(asEditorSends), stored);
    expect(saved).toEqual({ heading: '', body: '<p>x</p>', shorten: false });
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
      expect(body, fresh[i].kind).toEqual(specs[fresh[i].kind].defaults);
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

  it('checks every address in a picture, and takes embeds only from their own sites', () => {
    const [cards] = clean([{ kind: 'logos', body: JSON.stringify({ heading: 'L', logos: [
      { img: { jpg: '/media/a.jpg', webpset: '/media/a-400.webp 400w, https://evil.example/t.webp 2000w' } },
      { img: { jpg: 'https://evil.example/a.jpg', webpset: '/media/a-400.webp 400w, //evil.example/x.webp 800w', w: -1, h: 1e308 } },
      { img: { jpg: '/media/b.jpg', avif: '/assets/uploads/b-123.avif 123w', w: 123, h: '125' } },
    ] }) }]);
    expect(cards.logos).toEqual([{ img: { jpg: '/media/a.jpg' } }, { img: {} }, { img: { jpg: '/media/b.jpg', avif: '/assets/uploads/b-123.avif 123w', w: 123, h: '125' } }]);

    const embed = (url: string) => clean([{ kind: 'map', body: JSON.stringify({ embed: url }) }])[0].embed;
    expect(embed('https://www.google.com/maps/embed?pb=abc')).toBe('https://www.google.com/maps/embed?pb=abc');
    expect(embed('https://evil.example/frame')).toBe('');
    expect(embed('http://www.google.com/maps/embed')).toBe('');
    expect(embed('/admin')).toBe('');
    const calendly = (url: string) => clean([{ kind: 'eventSection', body: JSON.stringify({ eyebrow: '', heading: 'H', body: '', calendlyUrl: url }) }])[0].calendlyUrl;
    expect(calendly('https://calendly.com/safe-harbours/intro')).toBe('https://calendly.com/safe-harbours/intro');
    expect(calendly('https://calendly.com.evil.example/x')).toBe('');
  });

  // The old cleaner left some sections unreadable, and a database could hold a
  // type this code no longer knows. Neither may block editing the rest of the
  // page, and neither may be overwritten with blanks.
  it('keeps a stored section it cannot interpret exactly as stored, and refuses a new one', () => {
    const stored: KindAndBody[] = [
      { kind: 'textBlock', body: '{"heading": "Privacy", "body": "<p><a href=\\&quot;broken' },
      { kind: 'retiredKind', body: '{"x": 1}' },
      { kind: 'hero', body: '[]' },
    ];
    const kept = cleanBlocks(stored, storedValues(stored));
    expect(kept).toEqual({ ok: true, blocks: stored });
    expect(cleanBlocks([{ kind: 'retiredKind', body: '{"x": 2}' }], storedValues(stored)).ok).toBe(false);
    expect(cleanBlocks([{ kind: 'textBlock', body: '{broken' }], storedValues(stored)).ok).toBe(false);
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

// @vitest-environment jsdom
//
// Runs the real editor script (public/assets/composer.js) in a DOM, the way the
// admin page loads it, and checks what it sends when an editor saves. Together
// with the server's cleaner this is the whole save path: stored section → form
// → what the form posts → cleanBlocks → what gets stored.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BLOCK_KINDS, cleanBlocks, specsForEditor, storedValues, type KindAndBody } from './blocks';

// Tests run from the web/ folder. (The DOM environment replaces the global URL, so no file URLs here.)
const web = (path: string) => resolve(process.cwd(), path);
const composerSource = readFileSync(web('public/assets/composer.js'), 'utf8');

function seededPages(): Record<string, KindAndBody[]> {
  const row = /^INSERT INTO content_blocks \(page,slot,kind,body,position,state,updated_at\) VALUES \('([^']+)','[^']+','([^']+)','([\s\S]*)',\d+,'[a-z]+','[^']*'\);$/;
  const pages: Record<string, KindAndBody[]> = {};
  for (const file of readdirSync(web('db')).filter((f) => /^seed-.*\.sql$/.test(f))) {
    for (const line of readFileSync(web(`db/${file}`), 'utf8').split('\n')) {
      const m = row.exec(line);
      if (m) (pages[m[1]] ??= []).push({ kind: m[2], body: m[3].replaceAll("''", "'") });
      else if (line.startsWith('INSERT INTO content_blocks')) throw new Error(`${file}: could not read a seed row`);
    }
  }
  return pages;
}

interface SavePayload {
  blocks: KindAndBody[];
}

/** Load the editor with these stored sections. Returns helpers to act on the form and read what it posts. */
function openEditor(blocks: KindAndBody[]) {
  const config = {
    config: { palette: BLOCK_KINDS, single: null, numbered: false, addLabel: null },
    specs: specsForEditor(),
    blocks,
    save: { url: '/save', body: {} },
    publish: { url: '/publish', body: {} },
  };
  document.body.innerHTML = `
    <script type="application/json" id="cms-composer-config"></script>
    <span id="save"></span>
    <div id="errbar" hidden><span id="errmsg"></span><button id="retry"></button></div>
    <iframe id="preview"></iframe>
    <button id="publish"></button>
    <p id="livenote"></p>
    <ul id="composer"></ul>
    <div id="palette"></div>`;
  const cfg = document.getElementById('cms-composer-config');
  if (cfg) cfg.textContent = JSON.stringify(config);

  const posts: { url: string; payload: SavePayload }[] = [];
  vi.stubGlobal('fetch', (url: string, init: { body: string }) => {
    posts.push({ url, payload: JSON.parse(init.body) as SavePayload });
    return Promise.resolve({ json: () => Promise.resolve({ ok: true }) });
  });
  // The script is a plain browser script, not a module: run it as the page would.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- runs the shipped editor script under test
  (new Function(composerSource) as () => void)();

  /** What the form posts when asked to save now (Publish flushes a save first). */
  const save = (): KindAndBody[] => {
    posts.length = 0;
    const publish = document.getElementById('publish') as HTMLButtonElement;
    publish.disabled = false; // a previous click may still be "publishing"
    publish.click();
    const first = posts.find((p) => p.url === '/save');
    if (!first) throw new Error('the editor did not post a save');
    return first.payload.blocks;
  };
  const card = (i: number) => document.querySelectorAll<HTMLElement>('[data-block]')[i];
  const change = (el: Element | null, apply: (el: HTMLInputElement) => void) => {
    if (!el) throw new Error('field not found in the form');
    apply(el as HTMLInputElement);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  return { save, card, change };
}

const parse = (b: KindAndBody) => JSON.parse(b.body) as Record<string, unknown>;

beforeEach(() => {
  vi.useFakeTimers(); // the form debounces its autosave; nothing here should fire later
  vi.unstubAllGlobals();
});

describe('the editor form', () => {
  const pages = seededPages();

  // The whole save path for a page nobody edited: what the real form posts, run
  // through the server's cleaner, must be exactly what was stored.
  it.each(Object.keys(pages))('saves %s back exactly as stored when nothing was edited', (page) => {
    const stored = pages[page];
    const posted = openEditor(stored).save();
    expect(posted.map(parse)).toEqual(stored.map(parse));
    const cleaned = cleanBlocks(posted, storedValues(stored));
    expect(cleaned.ok && cleaned.blocks.map(parse)).toEqual(stored.map(parse));
  });

  it('does not send a setting the section never had and the editor never touched', () => {
    const stored = [{ kind: 'banner', body: JSON.stringify({ heading: 'Our Purpose', body: '<p>x</p>' }) }];
    const editor = openEditor(stored);
    editor.change(editor.card(0).querySelector('[data-field="heading"]'), (el) => { el.value = 'Our Purpose, edited'; });
    expect(parse(editor.save()[0])).toEqual({ heading: 'Our Purpose, edited', body: '<p>x</p>' });
  });

  it('sends a setting once the editor changes it, including changing it back', () => {
    const stored = [{ kind: 'banner', body: JSON.stringify({ heading: 'Our Purpose', body: '<p>x</p>' }) }];
    const editor = openEditor(stored);
    const toggle = editor.card(0).querySelector('[data-field="shorten"]');
    editor.change(toggle, (el) => { el.checked = true; });
    expect(parse(editor.save()[0]).shorten).toBe(true);
    editor.change(toggle, (el) => { el.checked = false; });
    expect(parse(editor.save()[0]).shorten).toBe(false);
  });

  it('treats list items the same way, and keeps values in them the form does not show', () => {
    const stored = [{ kind: 'faqs', body: JSON.stringify({ heading: 'FAQ', items: [{ q: 'One?', note: 'kept' }, { q: 'Two?', a: '<p>2</p>' }] }) }];
    const editor = openEditor(stored);
    expect(parse(editor.save()[0])).toEqual({ heading: 'FAQ', items: [{ q: 'One?', note: 'kept' }, { q: 'Two?', a: '<p>2</p>' }] });
    editor.change(editor.card(0).querySelector('[data-rep-item] [data-subfield="q"]'), (el) => { el.value = 'One, edited?'; });
    expect(parse(editor.save()[0]).items).toEqual([{ q: 'One, edited?', note: 'kept' }, { q: 'Two?', a: '<p>2</p>' }]);
  });

  it('sends a section it cannot interpret back untouched, and shows no fields for it', () => {
    const stored = [
      { kind: 'textBlock', body: '{"heading": "Privacy", "body": "<p><a href=\\&quot;broken' },
      { kind: 'retiredKind', body: '{"x": 1}' },
      { kind: 'heading', body: JSON.stringify({ text: 'Still editable' }) },
    ];
    const editor = openEditor(stored);
    expect(editor.card(0).querySelectorAll('input, textarea').length).toBe(0);
    expect(editor.card(1).querySelectorAll('input, textarea').length).toBe(0);
    editor.change(editor.card(2).querySelector('[data-field="text"]'), (el) => { el.value = 'Edited'; });
    const posted = editor.save();
    expect(posted.slice(0, 2)).toEqual(stored.slice(0, 2));
    const cleaned = cleanBlocks(posted, storedValues(stored));
    expect(cleaned.ok && cleaned.blocks.slice(0, 2)).toEqual(stored.slice(0, 2));
  });
});

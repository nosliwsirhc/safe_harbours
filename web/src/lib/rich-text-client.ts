// Lexical-powered rich-text widgets (MIT, no execCommand). Each `.rt` widget gets
// a Lexical editor on its `.rt-editor` surface, seeded from the adjacent hidden
// `.rt-value` input. On user edits, the serialized HTML is written back to that
// hidden input and a bubbling `input` event is dispatched — so the page's
// orchestration script (autosave/preview) treats it like any other field.
// Bridges via the hidden input so the two scripts stay decoupled.
import { createEditor, $getRoot, $getSelection, $isRangeSelection, $insertNodes, $createParagraphNode, FORMAT_TEXT_COMMAND } from 'lexical';
import { registerRichText, HeadingNode, QuoteNode, $createHeadingNode } from '@lexical/rich-text';
import { ListNode, ListItemNode, registerList, INSERT_UNORDERED_LIST_COMMAND, INSERT_ORDERED_LIST_COMMAND } from '@lexical/list';
import { $setBlocksType } from '@lexical/selection';
import { LinkNode, $toggleLink } from '@lexical/link';
import { $generateHtmlFromNodes, $generateNodesFromDOM } from '@lexical/html';
import { mergeRegister } from '@lexical/utils';
import { TableNode, TableRowNode, TableCellNode, registerTablePlugin, registerTableSelectionObserver } from '@lexical/table';

function attach(rt: Element) {
  const el = rt as HTMLElement;
  if (el.dataset.rtReady) return;
  el.dataset.rtReady = '1';

  const surface = el.querySelector<HTMLElement>('.rt-editor');
  const value = el.querySelector<HTMLInputElement>('.rt-value');
  const toolbar = el.querySelector<HTMLElement>('.rt-toolbar');
  if (!surface || !value) return;
  const tables = el.dataset.rtTables !== undefined;

  const editor = createEditor({
    namespace: 'sh-rich',
    // Without a class for it, a selection dragged across table cells is invisible.
    theme: { tableCellSelected: 'rt-cell-selected' },
    // Table nodes are registered only where the widget asks for them
    // (data-rt-tables: the article body), so an article that already holds a
    // table survives being opened and edited; without them the editor flattens
    // it to plain paragraphs. There is no toolbar button to insert one. Other
    // fields stay table-free, so a paste from a spreadsheet becomes paragraphs.
    nodes: [LinkNode, HeadingNode, QuoteNode, ListNode, ListItemNode, ...(tables ? [TableNode, TableRowNode, TableCellNode] : [])],
    onError: (e) => { console.error('[rich-text]', e); },
  });
  editor.setRootElement(surface);
  editor.setEditable(true);
  surface.setAttribute('contenteditable', 'true');
  // Accessible name for the editing surface (a <label> can't target a contenteditable).
  surface.setAttribute('role', 'textbox');
  surface.setAttribute('aria-multiline', 'true');
  surface.setAttribute('aria-label', el.dataset.rtLabel ?? 'Formatted text');
  mergeRegister(registerRichText(editor), registerList(editor));
  if (tables) mergeRegister(registerTablePlugin(editor), registerTableSelectionObserver(editor, true));

  // Reflect the current selection's bold/italic state on the toolbar toggles.
  const boldBtn = toolbar?.querySelector<HTMLElement>('[data-rt="bold"]');
  const italicBtn = toolbar?.querySelector<HTMLElement>('[data-rt="italic"]');
  if (boldBtn || italicBtn) {
    editor.registerUpdateListener(() => {
      editor.read(() => {
        const sel = $getSelection();
        const range = $isRangeSelection(sel);
        boldBtn?.setAttribute('aria-pressed', String(range && sel.hasFormat('bold')));
        italicBtn?.setAttribute('aria-pressed', String(range && sel.hasFormat('italic')));
      });
    });
  }

  // Mirror edits to the hidden input + fire `input` so the page autosaves/previews.
  // Only a change to the content counts. Clicking into a field or moving the
  // cursor also commits an editor update, and the editor's own serialisation of
  // untouched text is rarely byte-identical to what is stored; treating that as
  // an edit would re-save (and so re-clean) text nobody changed. And if an edit
  // is undone back to the loaded content, the stored text itself is put back.
  const startTracking = () => {
    const stored = value.value;
    const loaded = editor.read(() => $generateHtmlFromNodes(editor, null));
    editor.registerUpdateListener(({ dirtyElements, dirtyLeaves }) => {
      if (dirtyElements.size === 0 && dirtyLeaves.size === 0) return;
      const html = editor.read(() => $generateHtmlFromNodes(editor, null));
      // A field that started empty and is emptied again holds an empty paragraph,
      // which is not the stored "": some sections show different content when an
      // optional field has anything in it.
      // (The paragraph may carry a direction or alignment left by pasted text.)
      const emptiedAgain = stored === '' && /^<p(?:\s[^>]*)?><br><\/p>$/.test(html);
      const next = html === loaded || emptiedAgain ? stored : html;
      if (value.value === next) return;
      value.value = next;
      value.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  // Seed from the stored HTML, THEN start tracking — so the initial seed can
  // never create a spurious draft just by opening the page.
  const initial = (value.value || '').trim();
  editor.update(
    () => {
      const root = $getRoot();
      root.clear();
      if (initial) {
        const dom = new DOMParser().parseFromString(initial, 'text/html');
        const nodes = $generateNodesFromDOM(editor, dom);
        root.select();
        $insertNodes(nodes);
      }
    },
    { onUpdate: startTracking },
  );

  // Toolbar: Lexical commands instead of execCommand. mousedown + preventDefault
  // keeps the selection in the editor.
  toolbar?.addEventListener('mousedown', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-rt]');
    if (!btn) return;
    e.preventDefault();
    const cmd = btn.dataset.rt;
    if (cmd === 'bold' || cmd === 'italic') {
      editor.dispatchCommand(FORMAT_TEXT_COMMAND, cmd);
    } else if (cmd === 'h2' || cmd === 'h3') {
      editor.update(() => {
        const sel = $getSelection();
        if ($isRangeSelection(sel)) $setBlocksType(sel, () => $createHeadingNode(cmd));
      });
    } else if (cmd === 'p') {
      editor.update(() => {
        const sel = $getSelection();
        if ($isRangeSelection(sel)) $setBlocksType(sel, () => $createParagraphNode());
      });
    } else if (cmd === 'ul') {
      editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined);
    } else if (cmd === 'ol') {
      editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined);
    } else if (cmd === 'link') {
      const url = prompt('Link address (https://…)');
      if (url !== null) {
        editor.update(() => {
          const sel = $getSelection();
          if ($isRangeSelection(sel)) $toggleLink(url.trim() || null);
        });
      }
    }
    editor.focus();
  });
}

export function initRichText() {
  document.querySelectorAll('.rt').forEach(attach);
  // Wire widgets added later (e.g. a new zig-zag step).
  const root = document.querySelector('.pane--edit') ?? document.body;
  new MutationObserver((muts) => {
    for (const m of muts) {
      for (const node of m.addedNodes) {
        if (!(node instanceof HTMLElement)) continue;
        if (node.matches('.rt')) attach(node);
        node.querySelectorAll('.rt').forEach(attach);
      }
    }
  }).observe(root, { childList: true, subtree: true });
}

# Editor content safety

Status: built, 2026-12-08. Branch `fix/editor-save`.

## What was wrong

An audit on 2026-12-08 found, and a local run reproduced, that the admin editor
damaged content:

- Re-saving a page with nothing changed stripped links. About Fostering lost one;
  the Privacy Policy lost all five and its saved data became unreadable.
- Saving an article flattened any table in it.
- Publish could replace a live page with nothing after a failed database read.

The editor in the browser was not the cause. It sends untouched fields back
exactly as stored. The server's cleaner knew 5 of the 22 section types and ran
the rest through a text cleaner as one blob of JSON. The list of section types
existed in five places and had drifted.

## The design

```
Editor in the browser
  sends every section; fields nobody touched go back exactly as stored,
  and a field the section never had is not sent until the editor changes it
        |
        v
Server looks the section type up in the ONE list  (web/src/lib/blocks.ts)
        |
        |  for each field
        v
  unchanged  -> keep it exactly        (identical to what the page already stores)
  changed    -> clean it by its kind   (text, formatted text, link, picture, choice)
  unreadable -> refuse the whole save  (the editor shows an error; nothing is stored)
        |
        v
Draft is stored                        (same table as before; no database change)
        |
        v  Publish
Publish copies the draft to the live page
  refuses if the draft cannot be read; does nothing when there is no draft
```

The editor script and the server read the same list, so they cannot drift apart
again. Tests fail if a section type has no renderer, or uses a field kind the
editor script cannot draw.

"Keep what is already stored, clean only what changed" is how WordPress treats
content its editor does not recognise: it keeps the original untouched
([the "Unsupported" block](https://developer.wordpress.org/block-editor/reference-guides/core-blocks/core-blocks-text/core-block-missing/)).

## What review added (2026-12-08)

Two outside reviews (Claude Opus 5.5, Gemini 4 Neon) found no way to store
script, and these gaps, all fixed before merge:

- The form fills in a field a section never had, so a save turned "missing"
  into an explicit empty value. Our Story's banner would have gone from narrow
  to wide. Missing now stays missing (first on the server and in the editor script;
  later in the editor script only, see below), and the tests
  send what a real form sends.
- Campaign pages and articles still saved after a failed read. They now use
  reads that report failure, as fixed pages did.
- Clicking into a text box counted as an edit. Only a content change does now.
- The editor could open blank fields over content it could not read, and the
  next save stored the blanks. Such a section is now shown locked and kept
  exactly as stored.
- Publish reported success with nothing to publish, and ran after a failed save.
- The seed-replay test skipped two sections whose text holds an unusual line
  separator. It now reads every row and fails on one it cannot read.
- Second round: the article editor has its own save code and still published
  after a failed save; fixed, and it now shows the server's message too. The
  article editor and both remaining publish functions use reads that report
  failure. The rule for "the form's empty state" existed three times (server,
  editor script, test); it is now one function, and the editor script receives
  each field's empty state with the list.
- "Missing stays missing" was first enforced by the server guessing, page-wide,
  whether an empty value was deliberate. Both second-round reviews found
  sequences where the guess threw away a real choice (tick a switch, then untick
  it). The guess is gone. The editor form knows exactly which fields a section
  or list item never had and which the editor has touched, and sends
  accordingly; the server treats whatever arrives as a choice. A test now runs
  the real editor script (in jsdom) over every seeded page.
- Smaller: the table-cell clean-up stays inside its cell; cell spans, picture
  addresses, and map and scheduler addresses are checked more tightly; phone
  links are accepted; tables are switched on only for the article editor.

## Decisions (owner, 2026-12-08, from question prompts)

- **Shall I build it?** "Yes, build it (Recommended)".
- **The 4 custom sections** (two on the home page, one on Program Description,
  one on Complaints), built from column layouts the text box cannot show:
  "Rebuild them now". They became three section types with editable fields:
  `columnLists`, `reasonsBanner`, `introBand`.
- **Tables in three articles:** "Add table support (Recommended)", using the
  editor library's table add-on (`@lexical/table`). Tables survive editing and
  cell text can be changed; there are no buttons to add rows or columns.
- **Deploys:** "Leave deploys off for now". The Cloudflare key in GitHub is
  invalid, so the deploy step fails on every merge until it is replaced.

No database structure changes. The seed rows for the four custom sections were
rewritten as the new section types; that moves rows, not structure.

## What I searched for before writing helpers

- A cleaner for section content: two copies of the same five-type function
  (`lib/clean-block.ts`, `api/admin/blocks.ts`). Both removed; one cleaner now.
- A field description for section types: the editor script's own `SPECS` and
  `DEFAULTS`. Moved to `lib/blocks.ts` rather than written a second time.
- An HTML sanitiser: `xss`, already a dependency, already used. Kept, with
  tables, quotes and text alignment added to what it allows.
- A helper for writing JSON into a `<script>` tag: none (four call sites used
  `JSON.stringify` directly). Added `lib/script-json.ts` and used it where
  stored text reaches a script tag.

## Left for later

- Formatted text is checked tag by tag, not as a tree. A hand-built request with
  an editor's session could store an unclosed table that swallows the sections
  after it on that page. The editor itself cannot produce one.
- Two editors on the same page: the last save wins, as before.
- A link typed without its scheme ("example.org") is saved as empty while the
  box still shows what was typed. The form should say so.
- A few styled links and headings on four pages keep their styling only until an
  editor edits that same field: the text box does not carry a link's button
  style. A proper "button" field would fix it.
- `richSection` stays as a locked type so an older database row still renders.
  It can be deleted once no database holds one.
- The seed generators (`web/db/gen-seed-*.py`) no longer reproduce three of the
  seed files. They are due to be retired with the other one-off scripts.

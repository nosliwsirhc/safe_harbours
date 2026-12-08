// Writing data into a <script> tag (editor config, structured data for search
// engines). JSON.stringify alone is not enough there: stored text containing
// "</script>" would close the tag early and the rest would be read as HTML.
// Escaping "<" inside the JSON keeps it one valid JSON value that cannot end
// the tag, and JSON.parse reads it back unchanged.

/** JSON for use with `set:html` inside a <script type="application/json|ld+json">. */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

/**
 * What an admin screen answers when its data could not be read. It does not
 * open with empty data, because the next save from an empty screen would store
 * that emptiness over the real content.
 */
export function notLoaded(what: string): Response {
  return new Response(`${what} could not be loaded just now, so this screen was not opened. Nothing was changed. Reload to try again.`, {
    status: 503,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}

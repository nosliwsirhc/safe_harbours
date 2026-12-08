/** A JSON answer from an endpoint. */
export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/**
 * A request's body as a JSON object, or null when it is not one (not JSON, or a
 * list, a number, null). Reading a field off `null` would otherwise crash the
 * endpoint with a 500 where a 400 is the honest answer.
 */
export async function readJsonObject(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

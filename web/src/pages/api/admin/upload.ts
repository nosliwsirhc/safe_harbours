import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { isAuthed } from '../../../lib/admin';
import { imageSize } from 'image-size';
import { processImage } from '../../../lib/image-process';
import { json } from '../../../lib/json-response';

// On-demand: resize an uploaded image (in the Worker, via WASM) into WebP + JPEG
// variants at several widths, store them in R2, and return a responsive manifest.
export const prerender = false;

const MAX_BYTES = 8 * 1024 * 1024; // cap input so the Worker resize stays within budget
// Decoding takes 4 bytes per pixel, several times over, inside a Worker's 128 MB.
// The admin screens shrink a picture to this size before sending
// (upload-image.js, the same number); one that arrives larger anyway is refused.
// At most 2400 × 2400 is about 23 MB decoded.
const MAX_SIDE = 2400;
const WIDTHS = [480, 768, 1024, 1536];

export const POST: APIRoute = async ({ request }) => {
  if (!(await isAuthed(request))) return json({ ok: false, error: 'Unauthorized' }, 401);

  const media = (env as unknown as { MEDIA?: R2Bucket }).MEDIA;
  if (!media) return json({ ok: false, error: 'Image storage is not set up yet.' }, 500);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ ok: false, error: 'Bad upload.' }, 400);
  }

  const file = form.get('file');
  if (!(file instanceof File)) return json({ ok: false, error: 'No file received.' }, 400);
  if (file.type !== 'image/jpeg' && file.type !== 'image/png') {
    return json({ ok: false, error: 'Please upload a JPEG or PNG image.' }, 415);
  }
  if (file.size > MAX_BYTES) return json({ ok: false, error: 'Image is too large (max 8 MB).' }, 400);

  const bytes = await file.arrayBuffer();
  // Read the size from the file's header, before decoding any pixels.
  let width: number;
  let height: number;
  try {
    ({ width, height } = imageSize(new Uint8Array(bytes)));
  } catch {
    return json({ ok: false, error: 'Could not read that image. Please try a JPEG or PNG.' }, 422);
  }
  if (width > MAX_SIDE || height > MAX_SIDE) {
    return json({ ok: false, error: `That image is ${width} × ${height} pixels, which is too large to resize here. Please make it ${MAX_SIDE} pixels or less on its longer side and try again.` }, 413);
  }

  let processed;
  try {
    processed = await processImage(bytes, file.type, WIDTHS);
  } catch {
    return json({ ok: false, error: 'Could not process that image. Please try a JPEG or PNG.' }, 422);
  }

  const id = crypto.randomUUID();
  const webpParts: string[] = [];
  const jpgParts: string[] = [];
  let fallbackJpg = '';
  try {
    for (const v of processed.variants) {
      const wk = `uploads/${id}-${v.width}.webp`;
      const jk = `uploads/${id}-${v.width}.jpg`;
      await media.put(wk, v.webp, { httpMetadata: { contentType: 'image/webp' } });
      await media.put(jk, v.jpg, { httpMetadata: { contentType: 'image/jpeg' } });
      webpParts.push(`/media/${wk} ${v.width}w`);
      jpgParts.push(`/media/${jk} ${v.width}w`);
      fallbackJpg = `/media/${jk}`; // last = largest
    }
  } catch (err) {
    console.error('admin/upload: store failed', err);
    return json({ ok: false, error: 'Could not save the image. Please try again.' }, 500);
  }

  const img = {
    w: processed.w,
    h: processed.h,
    jpg: fallbackJpg,
    webpset: webpParts.join(', '),
    jpgset: jpgParts.join(', '),
  };
  return json({ ok: true, img });
};

import { readFile, stat } from 'node:fs/promises';

// Read on every request, so a new image or path never needs a rebuild.
export const dynamic = 'force-dynamic';

const MAX_BYTES = 5 * 1024 * 1024;

/** The type comes from the content: in Docker the file is mounted without its extension. */
function imageType(data: Buffer): string | null {
  if (data.subarray(0, 4).toString('hex') === '89504e47') return 'image/png';
  if (data.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg';
  if (
    data.subarray(0, 4).toString('latin1') === 'RIFF' &&
    data.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (data.subarray(0, 1024).toString('utf8').includes('<svg')) return 'image/svg+xml';
  return null;
}

/** The restaurant's KHQR image, from the file named by KHQR_IMAGE_PATH. */
export async function GET() {
  const path = process.env.KHQR_IMAGE_PATH;
  try {
    if (!path) return new Response(null, { status: 404 });
    const info = await stat(path);
    if (!info.isFile() || info.size > MAX_BYTES) return new Response(null, { status: 404 });
    const data = await readFile(path);
    const type = imageType(data);
    if (!type) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(data), {
      headers: {
        'Content-Type': type,
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}

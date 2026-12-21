import sharp from 'sharp';

/**
 * Longest edge, in pixels, of a logo embedded in a server-made PDF. Receipts
 * print it in an 80 × 34 pt box and results in 100 × 44 pt, so 600 px is
 * well past print sharpness (about 400 dpi at the larger box).
 */
const MAX_EDGE = 600;

/**
 * A PNG or JPEG logo at or under this size is embedded unchanged. Logos the
 * backend has already shrunk at upload land well under it, so only old,
 * oversized uploads are re-encoded here.
 */
const EMBED_AS_IS_BYTES = 300 * 1024;

/**
 * Fetches the school logo and returns it as a small data URL for
 * @react-pdf/renderer, or null when there is none.
 *
 * Schools upload logos as they have them, often a 1–2 MB photo-sized file;
 * embedding that as-is made every receipt about 2 MB for a stamp-sized
 * image. The logo is shrunk here, when the PDF is made, so it covers every
 * school's existing logo without re-uploading and leaves the original
 * untouched for other uses. A small PNG or JPEG is used exactly as stored.
 * A larger logo with transparency stays PNG (lossless when it fits); one
 * without becomes JPEG. If shrinking fails, the original is used.
 */
export async function fetchPdfLogo(logoUrl: string | null): Promise<string | null> {
  if (!logoUrl) return null;
  let original: Buffer;
  let contentType: string;
  try {
    const res = await fetch(logoUrl);
    if (!res.ok) return null;
    original = Buffer.from(await res.arrayBuffer());
    contentType = res.headers.get('content-type') ?? 'image/png';
  } catch {
    return null; // no logo: the PDF renders without it
  }
  try {
    const img = sharp(original, { failOn: 'none' }).rotate();
    const { hasAlpha, format } = await img.metadata();
    // Already small and in a format the PDF can embed (every logo saved by the
    // backend's upload shrink is): use it exactly as stored, so a logo is
    // never compressed twice.
    if (original.length <= EMBED_AS_IS_BYTES && (format === 'png' || format === 'jpeg')) {
      return `data:image/${format};base64,${original.toString('base64')}`;
    }
    const resized = img.resize(MAX_EDGE, MAX_EDGE, { fit: 'inside', withoutEnlargement: true });
    let out: Buffer;
    if (hasAlpha) {
      // Lossless first; reduce colours only if lossless is still heavy.
      out = await resized.clone().png({ compressionLevel: 9 }).toBuffer();
      if (out.length > EMBED_AS_IS_BYTES) {
        out = await resized.png({ compressionLevel: 9, palette: true, quality: 95 }).toBuffer();
      }
    } else {
      out = await resized.flatten({ background: '#ffffff' }).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
    }
    if (out.length < original.length) {
      return `data:image/${hasAlpha ? 'png' : 'jpeg'};base64,${out.toString('base64')}`;
    }
  } catch {
    // not an image sharp can read: fall through to the original
  }
  return `data:${contentType};base64,${original.toString('base64')}`;
}

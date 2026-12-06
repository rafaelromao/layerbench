import type { Layout } from '@layerbench/core';
import { safeParseLayout, toCanonicalJson } from '@layerbench/core';

/**
 * A whole layout carried in a link. The blob is the canonical document, deflate-compressed and
 * base64url-encoded without padding.
 */

function bytesToBase64Url(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let at = 0; at < bytes.length; at += 0x2000)
    parts.push(String.fromCharCode(...bytes.subarray(at, at + 0x2000)));
  return btoa(parts.join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(blob: string): Uint8Array {
  const padded = blob.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

/**
 * More than any layout document comes to. Deflate reaches a thousand to one, so a link of a few
 * kilobytes could otherwise unpack into hundreds of megabytes before the JSON is even looked at.
 */
export const MAX_INLINE_BYTES = 2_000_000;

async function collect(stream: ReadableStream<Uint8Array>, max = Infinity): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (total + value.length > max) {
      await reader.cancel().catch(() => {});
      throw new Error('inline layout too large');
    }
    total += value.length;
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

async function pipe(
  data: Uint8Array,
  transform: 'deflate' | 'inflate',
  max = MAX_INLINE_BYTES,
): Promise<Uint8Array> {
  const cs =
    transform === 'deflate' ? new CompressionStream('deflate') : new DecompressionStream('deflate');
  const writer = cs.writable.getWriter();
  // Corrupt input rejects on both ends of the stream; the read side is where it is reported, so the
  // write side is swallowed rather than surfacing as an unhandled rejection.
  const written = (async () => {
    // For tighter server budgets, do not hand the inflater the entire compressed body at once.
    const chunkSize = max < MAX_INLINE_BYTES ? 1024 : Math.max(data.length, 1);
    for (let offset = 0; offset < data.length; offset += chunkSize) {
      await writer.write(data.subarray(offset, offset + chunkSize) as unknown as BufferSource);
    }
    await writer.close();
  })().catch(() => {});
  const out = await collect(cs.readable, transform === 'inflate' ? max : Infinity);
  await written;
  return out;
}

/** Compress a layout into the blob used by `?layout=inline:…`. */
export async function encodeInline(layout: Layout): Promise<string> {
  return (await encodeInlineSnapshot(layout)).blob;
}

/** Measure the same canonical UTF-8 bytes the reader will inflate. */
export async function encodeInlineSnapshot(
  layout: Layout,
): Promise<{ blob: string; tooLarge: boolean }> {
  const bytes = new TextEncoder().encode(JSON.stringify(toCanonicalJson(layout)));
  const deflated = await pipe(bytes, 'deflate');
  return { blob: bytesToBase64Url(deflated), tooLarge: bytes.length > MAX_INLINE_BYTES };
}

/** Read a layout back out of an inline blob. */
export async function decodeInline(
  blob: string,
  max = MAX_INLINE_BYTES,
  requireCanonical = false,
): Promise<{ ok: true; layout: Layout } | { ok: false; error: string }> {
  try {
    const bytes = base64UrlToBytes(blob);
    if (requireCanonical && bytesToBase64Url(bytes) !== blob)
      return { ok: false, error: 'noncanonical inline layout' };
    const inflated = await pipe(bytes, 'inflate', max);
    const text = new TextDecoder('utf-8', { fatal: requireCanonical }).decode(inflated);
    const parsed = safeParseLayout(JSON.parse(text));
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (requireCanonical && JSON.stringify(toCanonicalJson(parsed.layout)) !== text)
      return { ok: false, error: 'noncanonical inline layout' };
    return { ok: true, layout: parsed.layout };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error && error.message === 'inline layout too large'
          ? 'inline layout too large'
          : 'invalid inline layout',
    };
  }
}

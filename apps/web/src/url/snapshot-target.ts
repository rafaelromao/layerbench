import { decodeInline, MAX_INLINE_BYTES } from './inline.js';
import { parsePortableTarget } from './share-target.js';

/** Validate an untrusted Worker target, including the snapshots it does not inspect. */
export async function openSnapshotTarget(
  target: string,
  origin: string,
): Promise<{ ok: true; href: string } | { ok: false; error: string }> {
  if (
    target.length > 48 * 1024 ||
    !/^[!-~]+$/.test(target) ||
    !/^\/(?:analyze|compare)\/?\?/.test(target)
  )
    return { ok: false, error: 'This share link contains an invalid target.' };
  const parsed = parsePortableTarget(target, origin, true, true);
  if (!parsed.ok) return parsed;
  for (const ref of [parsed.fragment.layout, parsed.fragment.b]) {
    if (ref === undefined) continue;
    if (!/^inline:[A-Za-z0-9_-]+$/.test(ref))
      return { ok: false, error: 'This share link contains an invalid layout snapshot.' };
    const decoded = await decodeInline(ref.slice('inline:'.length), MAX_INLINE_BYTES, true);
    if (!decoded.ok)
      return { ok: false, error: 'This share link contains an invalid layout snapshot.' };
  }
  const base = new URL(import.meta.env.BASE_URL, origin);
  return { ok: true, href: new URL(target.slice(1), base).href };
}

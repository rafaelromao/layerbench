import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/** From the working directory, as the other source-reading tests do: a jsdom module has an http URL. */
const src = resolve(process.cwd(), 'src');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const read = (path: string) => readFileSync(path, 'utf8');
/** Where the sources that use `pattern` are, relative to `src`. */
const using = (pattern: RegExp) =>
  sources(src)
    .filter((path) => pattern.test(read(path)))
    .map((path) => relative(src, path))
    .sort();

/**
 * Making a short link is one implementation: Share and Export both call `sharePublication`. A
 * second place that sends the request, keeps its key or remembers its links would be the two
 * publications this replaced, each with its own retry, its own cache and its own account rules.
 */
describe('one publication implementation', () => {
  it('sends the publish request from the service alone', () => {
    expect(using(/\bpublishSnapshot\b/)).toEqual([
      'sharing/publication.ts',
      // The transport the service uses: a function that posts, with no state of its own.
      'url/snapshot-api.ts',
    ]);
  });

  it('keeps the pending attempt and its idempotency key in the service alone', () => {
    expect(using(/layerbench\.snapshot\.pending/)).toEqual(['sharing/publication.ts']);
    // The key is minted by the service and only carried by the transport: nowhere else.
    expect(using(/deps\.uuid\(\)/)).toEqual(['sharing/publication.ts']);
    expect(using(/idempotencyKey/)).toEqual(['url/snapshot-api.ts']);
    for (const path of [
      'views/ShareButton.tsx',
      'export/ShareImageDialog.tsx',
      'sharing/ShortLinkControl.tsx',
    ])
      expect(read(join(src, path)), path).not.toMatch(/randomUUID|sessionStorage/);
  });

  it('has Share and Export publish through the shared control and service, not each its own', () => {
    for (const path of ['views/ShareButton.tsx', 'export/ShareImageDialog.tsx']) {
      expect(read(join(src, path)), path).toMatch(/ShortLinkControl/);
      expect(read(join(src, path)), path).not.toMatch(/sharingSession|verifyShareTarget/);
    }
  });

  it('has no image-only link service left', () => {
    expect(sources(src).filter((path) => /image-link/.test(path))).toEqual([]);
  });
});

import { bundledLayout } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { encodeInline } from './inline.js';
import { encodeRuleSnapshot } from './rule-snapshot.js';
import { openSnapshotTarget } from './snapshot-target.js';

describe('snapshot targets', () => {
  it('accepts only a validated relative portable Analyze target', async () => {
    expect(
      await openSnapshotTarget(
        '/analyze?corpus=pt-br-general&layout=qwerty&share=1',
        'https://example.com',
      ),
    ).toEqual({
      ok: true,
      href: 'https://example.com/analyze?corpus=pt-br-general&layout=qwerty&share=1',
    });
    expect(
      (
        await openSnapshotTarget(
          '//evil.example/analyze?layout=qwerty&share=1',
          'https://example.com',
        )
      ).ok,
    ).toBe(false);
  });

  it('rejects invalid inline layouts even when target structure is valid', async () => {
    const result = await openSnapshotTarget(
      '/analyze?corpus=pt-br-general&share=1#layout=inline%3Aaaaa',
      'https://example.com',
    );
    expect(result.ok).toBe(false);
  });

  it('rejects alternate inline encodings at the snapshot boundary', async () => {
    const layout = bundledLayout('colemak-dh')!;
    let blob = '';
    for (let i = 0; i < 20; i++) {
      blob = await encodeInline({ ...layout, name: `${layout.name}${'x'.repeat(i)}` });
      if (blob.length % 4 !== 0) break;
    }
    expect(blob.length % 4).not.toBe(0);
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const alternate = blob.slice(0, -1) + alphabet[alphabet.indexOf(blob.at(-1)!) + 1];
    const target = (value: string) =>
      `/analyze?corpus=en-general&share=1#layout=${encodeURIComponent(`inline:${value}`)}`;
    expect((await openSnapshotTarget(target(blob), 'https://example.com')).ok).toBe(true);
    expect((await openSnapshotTarget(target(alternate), 'https://example.com')).ok).toBe(false);
  });

  it('validates custom rule snapshots before opening', async () => {
    const snapshot = encodeRuleSnapshot({ globals: {}, rules: [] });
    const prefix =
      '/analyze?corpus=en-general&layout=qwerty&rules=custom%3Atest&share=1#rulesSnapshot=';
    expect(
      (await openSnapshotTarget(prefix + encodeURIComponent(snapshot), 'https://example.com')).ok,
    ).toBe(true);
    expect((await openSnapshotTarget(`${prefix}v1.aaaa`, 'https://example.com')).ok).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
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

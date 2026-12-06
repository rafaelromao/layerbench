import { describe, expect, it } from 'vitest';
import { isOAuthCallback, snapshotCode } from './snapshot-code.js';

describe('homepage snapshot code', () => {
  it('accepts exactly one case-sensitive six-character code', () => {
    expect(snapshotCode('?share=xPt0aO')).toEqual({ kind: 'code', code: 'xPt0aO' });
    expect(snapshotCode('?utm=example')).toEqual({ kind: 'absent' });
    for (const search of ['?share=', '?share=1', '?share=abcd%21f', '?share=abcdef&share=abcdef']) {
      expect(snapshotCode(search)).toEqual({ kind: 'invalid' });
    }
  });
});

describe('OAuth callback shape', () => {
  it('needs state with a code or an error, so stray fields leave a share code alone', () => {
    expect(isOAuthCallback('?code=a&state=b')).toBe(true);
    expect(isOAuthCallback('?error=access_denied&state=b')).toBe(true);
    for (const search of ['?share=xPt0aO&error_description=note', '?state=b', '?code=a', '']) {
      expect(isOAuthCallback(search)).toBe(false);
    }
  });
});

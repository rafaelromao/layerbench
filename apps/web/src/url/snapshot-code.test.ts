import { describe, expect, it } from 'vitest';
import { snapshotCode } from './snapshot-code.js';

describe('homepage snapshot code', () => {
  it('accepts exactly one case-sensitive six-character code', () => {
    expect(snapshotCode('?share=xPt0aO')).toEqual({ kind: 'code', code: 'xPt0aO' });
    expect(snapshotCode('?utm=example')).toEqual({ kind: 'absent' });
    for (const search of ['?share=', '?share=1', '?share=abcd%21f', '?share=abcdef&share=abcdef']) {
      expect(snapshotCode(search)).toEqual({ kind: 'invalid' });
    }
  });
});

import { describe, expect, it } from 'vitest';
import { base64url } from './base64url.js';

describe('base64url', () => {
  it('writes bytes in the alphabet an address may hold, with no padding', () => {
    expect(base64url(new Uint8Array([0xfb, 0xff, 0xfe]))).toBe('-__-');
    expect(base64url(new Uint8Array([0xff, 0xfe]))).toBe('__4');
    expect(base64url(new Uint8Array([0x61]))).toBe('YQ');
    expect(base64url(new Uint8Array())).toBe('');
  });

  it('writes a buffer of any size as Node does', () => {
    // Sizes around the parts it is read in, and a layout document's worth.
    for (const size of [1, 32, 0x1fff, 0x2000, 0x2001, 200_000]) {
      const bytes = Uint8Array.from({ length: size }, (_, i) => (i * 167 + (i >> 8)) & 0xff);
      expect(base64url(bytes)).toBe(Buffer.from(bytes).toString('base64url'));
    }
  });
});

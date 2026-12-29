import type { JsonObject } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { sameDocument } from '../custom/save-new.js';
import { sameStored } from './same-stored.js';

describe('whether two stored documents say the same', () => {
  it('is so whichever order their keys came in, and not where a value or a list differs', () => {
    expect(
      sameStored(
        { a: 1, b: { c: 2, d: [1, { e: 1, f: 2 }] } },
        { b: { d: [1, { f: 2, e: 1 }], c: 2 }, a: 1 },
      ),
    ).toBe(true);
    expect(sameStored({ a: 1 }, { a: 2 })).toBe(false);
    expect(sameStored({ a: [1, 2] }, { a: [2, 1] })).toBe(false);
    expect(sameStored({ a: 1 }, { a: 1, b: 1 })).toBe(false);
  });

  /**
   * The sync and a save tried again ask the same question in two ways, which part on what follows.
   * Both answers are kept: one way for both would change what one of them does.
   */
  describe('as the sync asks it, and as a save tried again does', () => {
    const accents = (first: string, second: string) => ({ [first]: 1, [second]: 2 });
    const reordered = (first: string, second: string) => ({ [second]: 2, [first]: 1 });
    it.each<[string, JsonObject, JsonObject, { sync: boolean; save: boolean }]>([
      [
        'a field that is undefined, and none',
        { a: undefined } as unknown as JsonObject,
        {},
        { sync: false, save: true },
      ],
      [
        'a field that is undefined, and one that is null',
        { a: undefined } as unknown as JsonObject,
        { a: null },
        { sync: true, save: false },
      ],
      [
        'two keys a language sorts as one, in the other order',
        accents('\u00e9', 'e\u0301'),
        reordered('\u00e9', 'e\u0301'),
        { sync: true, save: false },
      ],
    ])('%s', (_what, a, b, answers) => {
      expect({ sync: sameStored(a, b), save: sameDocument(a, b) }).toEqual(answers);
    });
  });
});

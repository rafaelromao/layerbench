import { describe, expect, it } from 'vitest';
import { LayoutCompileError, messageOf } from './compile.js';

describe('what was thrown, as text', () => {
  it('is the message of an error, of whatever class', () => {
    expect(messageOf(new Error('offline'))).toBe('offline');
    expect(messageOf(new TypeError('not a layout'))).toBe('not a layout');
    expect(messageOf(new LayoutCompileError(['one', 'two']))).toBe('one\ntwo');
    // Its message even when it has none, and never its class or its stack.
    expect(messageOf(new Error())).toBe('');
  });

  it('is the text of anything else, which a page may be handed too', () => {
    expect(messageOf('offline')).toBe('offline');
    expect(messageOf(503)).toBe('503');
    expect(messageOf(undefined)).toBe('undefined');
    expect(messageOf(null)).toBe('null');
    expect(messageOf({ message: 'offline' })).toBe('[object Object]');
  });
});

import { type Binding, bundledLayout, compileLayout } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import {
  type BindingTextContext,
  bindingText,
  parseBindingText,
  roundTrips,
  suggest,
} from './binding-text.js';

const compiled = compileLayout(bundledLayout('magic-romak') as never);

const ctx: BindingTextContext = {
  layers: compiled.layers.map((l) => ({ id: l.id, name: l.name })),
  hostLocale: compiled.hostLocale,
};

/** Parse the way the editor does. Throws the parse error so a failure names itself. */
function build(text: string, context: BindingTextContext = ctx): Binding {
  const r = parseBindingText(text, context);
  if (!r.ok) throw new Error(`${text}: ${r.error}`);
  return r.binding;
}

describe('binding text', () => {
  it('marks normalized bare characters as literal, but not explicit bindings or keycodes', () => {
    for (const text of ['ç', 'c\u0327']) {
      expect(parseBindingText(text, ctx)).toEqual({
        ok: true,
        binding: { kind: 'kp', symbol: 'ç' },
        literal: true,
      });
    }
    expect(parseBindingText('&kp f', ctx)).not.toHaveProperty('literal');
    expect(parseBindingText('SPACE', ctx)).not.toHaveProperty('literal');
  });
  it('reads the ZMK spelling of every kind the editor can build', () => {
    expect(build('&kp a')).toMatchObject({ kind: 'kp', symbol: 'a' });
    expect(build('&trans')).toEqual({ kind: 'trans' });
    expect(build('&none')).toEqual({ kind: 'none' });
    expect(build('&key_repeat')).toEqual({ kind: 'key_repeat' });
    expect(build('&caps_word')).toEqual({ kind: 'caps_word' });
    expect(build('&sentence_space')).toEqual({ kind: 'sentence_space' });
    expect(build('&mo alpha2')).toEqual({ kind: 'mo', layer: 'alpha2' });
    expect(build('&sl ccedil')).toEqual({ kind: 'sl', layer: 'ccedil' });
    expect(build('&to alpha1')).toEqual({ kind: 'to', layer: 'alpha1' });
    expect(build('&tog alpha2')).toEqual({ kind: 'tog', layer: 'alpha2' });
    expect(build('&auto_layer alpha2')).toEqual({ kind: 'auto_layer', layer: 'alpha2' });
    expect(build('&lt alpha2 a')).toMatchObject({ kind: 'lt', layer: 'alpha2' });
    expect(build('&sk LSHIFT')).toEqual({ kind: 'sk', mod: 'LSHIFT' });
    expect(build('&kp LSHIFT')).toEqual({ kind: 'mod', mod: 'LSHIFT' });
    expect(build('&dead ´')).toEqual({ kind: 'dead_key', diacritic: '´' });
    expect(build('&dead ´ ¨')).toEqual({ kind: 'dead_key', diacritic: '´', shifted: '¨' });
    expect(build('&uni →')).toMatchObject({ kind: 'unicode', symbol: '→' });
    expect(build('&macro ão')).toMatchObject({ kind: 'macro', symbols: 'ão' });
  });

  it('accepts the aliases and shorthands a ZMK user would reach for', () => {
    expect(build('&repeat')).toEqual({ kind: 'key_repeat' });
    expect(build('&capsword')).toEqual({ kind: 'caps_word' });
    expect(build('&autolayer alpha2')).toEqual({ kind: 'auto_layer', layer: 'alpha2' });
    expect(build('&uni →')).toMatchObject({ kind: 'unicode' });
    expect(build('&sk LSFT')).toEqual({ kind: 'sk', mod: 'LSHIFT' });
    expect(build('&sk RALT')).toEqual({ kind: 'sk', mod: 'RALT' });
  });

  it('names a layer by id, by name, or by the index ZMK uses', () => {
    const byIndex = compiled.layers[1].id;
    expect(build('&mo alpha2')).toEqual({ kind: 'mo', layer: 'alpha2' });
    expect(build('&mo Alpha 2'.replace(' 2', '2'))).toEqual({ kind: 'mo', layer: 'alpha2' });
    expect(build('&mo 1')).toEqual({ kind: 'mo', layer: byIndex });
  });

  it('uses layer numbers even when an imported internal ID is numeric', () => {
    const numeric: BindingTextContext = {
      ...ctx,
      layers: [
        { id: '1', name: 'Base' },
        { id: 'other', name: 'Other' },
      ],
    };
    expect(build('&mo 1', numeric)).toEqual({ kind: 'mo', layer: 'other' });
    expect(suggest('&mo O', numeric)).toEqual([
      { insert: '&mo 1', label: 'Other', hint: 'layer 1' },
    ]);
  });

  it('resolves a keycode to the symbol it types under the symbols host locale', () => {
    // Every bundled layout is `symbols`, where the simulator never reads `keycode` — a keycode
    // left unresolved here would be a key that silently types nothing.
    expect(compiled.hostLocale).toBe('symbols');
    expect(build('&kp A')).toMatchObject({ kind: 'kp', symbol: 'a' });
    expect(build('&kp N1')).toMatchObject({ kind: 'kp', symbol: '1', shifted: '!' });
    expect(build('&kp COMMA')).toMatchObject({ kind: 'kp', symbol: ',' });
    expect(build('&kp SPACE')).toMatchObject({ kind: 'kp', symbol: ' ' });
    // A symbol no keycode names stays itself.
    expect(build('&kp ç')).toMatchObject({ kind: 'kp', symbol: 'ç' });
    expect(build('&kp ão')).toMatchObject({ kind: 'kp', symbol: 'ão' });
  });

  it('keeps the keycode verbatim when the host locale resolves it', () => {
    const abnt2: BindingTextContext = { ...ctx, hostLocale: 'abnt2' };
    expect(build('&kp N1', abnt2)).toMatchObject({ kind: 'kp', keycode: 'N1' });
    expect(build('&kp LS(COMMA)', abnt2)).toMatchObject({ kind: 'kp', keycode: 'LS(COMMA)' });
  });

  it('treats a bare token as a tap, taking one grapheme literally', () => {
    expect(build('ç')).toMatchObject({ kind: 'kp', symbol: 'ç' });
    expect(build('.')).toMatchObject({ kind: 'kp', symbol: '.' });
    expect(build('1')).toMatchObject({ kind: 'kp', symbol: '1' });
    // Longer than one grapheme reads as a keycode name first, so `SPACE` and `N1` still work.
    expect(build('N1')).toMatchObject({ kind: 'kp', symbol: '1' });
    expect(build('ão')).toMatchObject({ kind: 'kp', symbol: 'ão' });
  });

  it('carries a tag, which adaptive branches match on', () => {
    expect(build('&kp ç tag:cedilla')).toMatchObject({ kind: 'kp', symbol: 'ç', tag: 'cedilla' });
    // A layer tap's tag is its tap's, read back as the text line writes it.
    const layerTap = build('&lt alpha2 a tag:a2');
    expect(layerTap).toEqual({
      kind: 'lt',
      layer: 'alpha2',
      tap: { kind: 'kp', symbol: 'a', tag: 'a2' },
    });
    expect(bindingText(compiled, layerTap)).toEqual({ text: '&lt 1 a tag:a2', exact: true });
    expect(build('&macro ão then alpha2 tag:a2')).toMatchObject({
      kind: 'macro',
      symbols: 'ão',
      tag: 'a2',
      then: [{ kind: 'sl', layer: 'alpha2' }],
    });
  });

  it('reads no name but the ones it knows', () => {
    for (const text of ['&adaptiveHV', '&ref altRepeat']) {
      expect(parseBindingText(text, ctx)).toMatchObject({ ok: false, error: /is not a behaviour/ });
    }
  });

  it('explains what is wrong instead of building something else', () => {
    expect(parseBindingText('', ctx)).toMatchObject({ ok: false });
    expect(parseBindingText('&nonsuch', ctx)).toMatchObject({ ok: false });
    expect(parseBindingText('&mo nowhere', ctx)).toMatchObject({ ok: false });
    expect(parseBindingText('&mo', ctx)).toMatchObject({ ok: false });
    expect(parseBindingText('&lt alpha2', ctx)).toMatchObject({ ok: false });
    expect(parseBindingText('&sk NOPE', ctx)).toMatchObject({ ok: false });
    expect(parseBindingText('&kp', ctx)).toMatchObject({ ok: false });
    const e = parseBindingText('&mo nowhere', ctx);
    expect(e.ok === false && e.error).toContain('Alpha 2');
  });

  it('writes a binding back as the text that parses to it', () => {
    const roundTrips = [
      '&kp a',
      '&trans',
      '&none',
      '&key_repeat',
      '&caps_word',
      '&sentence_space',
      '&mo alpha2',
      '&sl ccedil',
      '&to alpha1',
      '&tog alpha2',
      '&auto_layer alpha2',
      '&lt alpha2 a',
      '&sk LSHIFT',
      '&kp LSHIFT',
      '&dead ´',
      '&dead ´ ¨',
      '&uni →',
      '&macro ão',
      '&macro ão then alpha2',
      '&kp ç tag:cedilla',
    ];
    for (const text of roundTrips) {
      const written = bindingText(compiled, build(text));
      expect(written.exact).toBe(true);
      expect(build(written.text)).toEqual(build(text));
    }
  });

  it('writes a space as its keycode name, since it has no visible spelling', () => {
    expect(bindingText(compiled, { kind: 'kp', symbol: ' ' }).text).toBe('&kp SPACE');
    expect(build('&kp SPACE')).toMatchObject({ symbol: ' ' });
  });

  it('marks a binding it would have to truncate, rather than truncating it', () => {
    const cases: Binding[] = [
      { kind: 'adaptive', default: { kind: 'kp', symbol: 'h' } },
      { kind: 'hold_tap', tap: { kind: 'kp', symbol: 'a' }, hold: { kind: 'mo', layer: 'alpha2' } },
      {
        kind: 'mod_morph',
        mods: ['LSHIFT'],
        default: { kind: 'kp', symbol: 'a' },
        morphed: { kind: 'kp', symbol: 'b' },
      },
      { kind: 'tap_dance', bindings: [{ kind: 'kp', symbol: 'a' }] },
      { kind: 'caps_word', continueList: ['-'] },
      { kind: 'sl', layer: 'alpha2', quickRelease: true },
      { kind: 'macro', steps: [{ kind: 'kp', symbol: 'a' }] },
    ];
    for (const b of cases) {
      const written = bindingText(compiled, b);
      expect(written.exact).toBe(false);
      expect(written.why).toBeTruthy();
      // There is still something to show on screen: the legend the key draws.
      expect(written.text).not.toBe('');
    }
  });

  it('locks rather than flattens the bindings a bundled layout actually holds', () => {
    // The space key on Magic Romak is a hold-tap, which the text has no spelling for: offered as its
    // legend, it would be one keystroke from becoming a bare key press.
    const pos = compiled.keyIndex.get('L0') as number;
    const space = compiled.layers[0].bindings[pos];
    expect(space.kind).toBe('hold_tap');
    expect(bindingText(compiled, space).exact).toBe(false);
  });

  it('completes behaviour names, then that behaviour argument', () => {
    expect(suggest('&m', ctx).map((s) => s.insert)).toContain('&mo');
    expect(suggest('&m', ctx).map((s) => s.insert)).toContain('&macro');
    expect(suggest('&ada', ctx)).toEqual([]);
    expect(suggest('&mo ', ctx).map((s) => s.label)).toContain('Alpha 2');
    expect(suggest('&mo alph', ctx).map((s) => s.insert)).toContain('&mo 1');
    expect(suggest('&sk L', ctx).map((s) => s.label)).toContain('LSHIFT');
    expect(suggest('&kp a b c', ctx)).toEqual([]);
  });

  it('names the ZMK module a behaviour comes from', () => {
    const hint = (insert: string) => suggest('&', ctx).find((s) => s.insert === insert)?.hint;
    expect(hint('&auto_layer')).toBe('behaviour of urob/zmk-auto-layer');
    expect(hint('&unicode')).toBe('behaviour of urob/zmk-unicode');
    expect(hint('&mo')).toBe('behaviour');
    expect(hint('&dead_key')).toBe('behaviour');
    expect(hint('&sentence_space')).toBe('behaviour of rafaelromao/zmk-sentence-case');
  });
});

describe('whether text reads back as the binding it was written for', () => {
  const textOf = (b: Binding) => bindingText(compiled, b).text;

  it('does for what the syntax says whole, whatever order the fields come in', () => {
    const macro = build('&macro ão');
    expect(roundTrips(textOf(macro), macro, ctx)).toBe(true);
    const reordered: Binding = { symbol: 'q', kind: 'kp' };
    expect(roundTrips(textOf(reordered), reordered, ctx)).toBe(true);
  });

  it('does not for a key press with a shifted output the text has no room for', () => {
    const odd: Binding = { kind: 'kp', symbol: ',', shifted: ';' };
    expect(bindingText(compiled, odd).exact).toBe(true);
    expect(roundTrips(textOf(odd), odd, ctx)).toBe(false);
  });
});

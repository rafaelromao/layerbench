import { type Binding, compileLayout, FAMILY_NAME, type Layout } from '@layerbench/core';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BindingEditor, type EditorScope } from './bodies.js';

const layout: Layout = {
  format: 'layerbench/layout@1',
  name: 'T',
  geometry: { preset: '3x5+2' },
  keys: { space: 'R0' },
  layers: [
    { id: 'base', name: 'Base', bindings: {} },
    { id: 'num', name: 'Num', bindings: {} },
  ],
};
const compiled = compileLayout(layout);
const scope: EditorScope = {
  compiled,
  text: { layers: compiled.layers.map((l) => ({ id: l.id, name: l.name })), hostLocale: 'symbols' },
};

const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });

/** The links the editor shows for a key. */
function links(value: Binding): (string | null)[] {
  render(<BindingEditor scope={scope} value={value} onChange={vi.fn()} />);
  return screen.queryAllByRole('link').map((a) => a.getAttribute('href'));
}

describe('a key ZMK needs a module for', () => {
  it.each<[string, Binding, string]>([
    ['an adaptive key', { kind: 'adaptive', default: kp('h') }, 'urob/zmk-adaptive-key'],
    [
      'an alt repeat',
      { kind: 'adaptive', default: { kind: 'key_repeat' } },
      'urob/zmk-adaptive-key',
    ],
    ['an auto layer', { kind: 'auto_layer', layer: 'num' }, 'urob/zmk-auto-layer'],
    [
      'a morph on a layer',
      { kind: 'layer_morph', layers: ['num'], active: kp('b'), inactive: kp('a') },
      'rafaelromao/zmk-layer-morph',
    ],
    ['a Unicode key', { kind: 'unicode', symbol: '→' }, 'urob/zmk-unicode'],
    ['a sentence space', { kind: 'sentence_space' }, 'rafaelromao/zmk-sentence-case'],
    [
      'a morph after a sentence',
      { kind: 'sentence_morph', default: kp('a'), pending: kp('b') },
      'rafaelromao/zmk-sentence-case',
    ],
    [
      'a tap-hold whose tap is an adaptive key',
      {
        kind: 'hold_tap',
        tap: { kind: 'adaptive', default: kp('h') },
        hold: { kind: 'mo', layer: 'num' },
      },
      'urob/zmk-adaptive-key',
    ],
  ])('links the module of %s', (_, value, repo) => {
    expect(links(value)).toEqual([`https://github.com/${repo}`]);
    expect(screen.getByRole('link', { name: repo })).toHaveAttribute('target', '_blank');
  });
});

describe('a key stock ZMK has', () => {
  it.each<[string, Binding]>([
    ['a symbol', kp('a')],
    ['a momentary layer', { kind: 'mo', layer: 'num' }],
    ['a one-shot layer', { kind: 'sl', layer: 'num' }],
    ['a toggle', { kind: 'tog', layer: 'num' }],
    ['a one-shot modifier', { kind: 'sk', mod: 'LSHIFT' }],
    ['a tap-hold', { kind: 'hold_tap', tap: kp('a'), hold: { kind: 'mod', mod: 'LCTRL' } }],
    ['a repeat', { kind: 'key_repeat' }],
    ['a macro', { kind: 'macro', symbols: 'qu' }],
    ['a tap dance', { kind: 'tap_dance', bindings: [kp('a'), kp('b')] }],
    [
      'a morph with a modifier',
      { kind: 'mod_morph', mods: ['LSHIFT', 'RSHIFT'], default: kp(','), morphed: kp(';') },
    ],
    ['caps word', { kind: 'caps_word' }],
    ['a dead key', { kind: 'dead_key', diacritic: '´' }],
  ])('names no module for %s', (_, value) => {
    expect(links(value)).toEqual([]);
  });
});

describe('a morph with a modifier', () => {
  const morph: Binding = {
    kind: 'mod_morph',
    mods: ['LSHIFT', 'RSHIFT'],
    default: kp(','),
    morphed: kp(';'),
  };

  it('offers each modifier, as a sentence names it, Shift first', () => {
    render(<BindingEditor scope={scope} value={morph} onChange={vi.fn()} />);
    const choice = within(screen.getByRole('group', { name: 'Modifier that changes it' }));
    const names = ['Shift', 'Control', 'Alt', 'Command'];
    expect(choice.getAllByRole('radio')).toEqual(
      names.map((name) => choice.getByRole('radio', { name })),
    );
    expect([...names].sort()).toEqual(Object.values(FAMILY_NAME).sort());
  });

  it('takes either side of the modifier chosen', async () => {
    const onChange = vi.fn();
    render(<BindingEditor scope={scope} value={morph} onChange={onChange} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Command' }));
    expect(onChange).toHaveBeenLastCalledWith({ ...morph, mods: ['LGUI', 'RGUI'] });
  });
});

describe('a morph on a layer', () => {
  it('says it changes while any of its layers is on, as zmk-layer-morph does', () => {
    const morph: Binding = {
      kind: 'layer_morph',
      layers: ['num'],
      active: kp('b'),
      inactive: kp('a'),
    };
    render(<BindingEditor scope={scope} value={morph} onChange={vi.fn()} />);
    expect(screen.getByText('Changes while any of these is on.')).toBeInTheDocument();
  });
});

describe('a morph that turns shift into caps word', () => {
  const shiftShift: Binding = {
    kind: 'mod_morph',
    mods: ['LSHIFT', 'RSHIFT'],
    default: { kind: 'sk', mod: 'LSHIFT' },
    morphed: { kind: 'caps_word', continueList: ['_'] },
  };

  it('is a morph with Shift, plain a modifier and becoming caps word, with its own list', () => {
    render(<BindingEditor scope={scope} value={shiftShift} onChange={vi.fn()} />);
    expect(screen.getByLabelText('Plain kind')).toHaveValue('modifier');
    expect(screen.getByLabelText('Becomes kind')).toHaveValue('capsword');
    expect(screen.getByLabelText(/symbols that do not end the word/i)).toHaveValue('_');
    expect(screen.queryAllByRole('link')).toEqual([]);
  });

  it('is made by choosing Caps word for what the morph becomes', async () => {
    const onChange = vi.fn();
    const morph: Binding = { ...shiftShift, morphed: kp('x') } as Binding;
    render(<BindingEditor scope={scope} value={morph} onChange={onChange} />);
    const becomes = screen.getByLabelText('Becomes kind');
    expect(within(becomes).getByRole('option', { name: 'Caps word' })).toBeInTheDocument();
    await userEvent.selectOptions(becomes, 'capsword');
    expect(onChange).toHaveBeenLastCalledWith({ ...shiftShift, morphed: { kind: 'caps_word' } });
  });

  it('offers caps word for what the morph is plain too', () => {
    render(<BindingEditor scope={scope} value={shiftShift} onChange={vi.fn()} />);
    expect(
      within(screen.getByLabelText('Plain kind')).getByRole('option', { name: 'Caps word' }),
    ).toBeInTheDocument();
  });
});

describe('a momentary layer that comes on only while another layer is on', () => {
  const gatedLayout: Layout = {
    format: 'layerbench/layout@1',
    name: 'T',
    geometry: { preset: '3x5+2' },
    keys: { space: 'R0' },
    layers: [
      { id: 'base', name: 'Base', bindings: {} },
      { id: 'num', name: 'Num', bindings: {} },
      { id: 'sym', name: 'Sym', bindings: {} },
    ],
  };
  const gatedCompiled = compileLayout(gatedLayout);
  const gatedScope: EditorScope = {
    compiled: gatedCompiled,
    text: {
      layers: gatedCompiled.layers.map((l) => ({ id: l.id, name: l.name })),
      hostLocale: 'symbols',
    },
  };
  const open: Binding = { kind: 'mo', layer: 'num', requiresLayer: '' };
  const gated: Binding = { kind: 'mo', layer: 'num', requiresLayer: 'sym' };

  it('offers the layers it could wait on, neither the base nor the target', () => {
    render(<BindingEditor scope={gatedScope} value={open} onChange={vi.fn()} />);
    const gate = within(screen.getByRole('group', { name: 'Only while layer is on' }));
    expect(gate.queryByRole('button', { name: /Base/ })).not.toBeInTheDocument();
    expect(gate.queryByRole('button', { name: /Num/ })).not.toBeInTheDocument();
    expect(gate.getByRole('button', { name: /Sym/ })).toBeInTheDocument();
    expect(screen.getByText(/whole hold/)).toBeInTheDocument();
  });

  it('takes the layer picked as the one it waits on', async () => {
    const onChange = vi.fn();
    render(<BindingEditor scope={gatedScope} value={open} onChange={onChange} />);
    await userEvent.click(
      within(screen.getByRole('group', { name: 'Only while layer is on' })).getByRole('button', {
        name: /Sym/,
      }),
    );
    expect(onChange).toHaveBeenLastCalledWith(gated);
  });

  it('lets go of the layer it waits on when its chip is picked again', async () => {
    const onChange = vi.fn();
    render(<BindingEditor scope={gatedScope} value={gated} onChange={onChange} />);
    const chip = within(screen.getByRole('group', { name: 'Only while layer is on' })).getByRole(
      'button',
      { name: /Sym/ },
    );
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(chip);
    // Letting go drops the field, as `withOptional` does.
    expect(onChange).toHaveBeenLastCalledWith({ kind: 'mo', layer: 'num' });
  });
});

describe('the Shifted symbol a layout is assumed to have', () => {
  const pairs: EditorScope = {
    compiled,
    text: { ...scope.text, assumedPairs: new Map([[',', '<']]) },
  };
  const hints = (value: Binding) => {
    render(<BindingEditor scope={pairs} value={value} onChange={vi.fn()} />);
    return screen
      .queryAllByRole('textbox', { name: /shifted symbol/i, hidden: true })
      .map((field) => field.getAttribute('placeholder'));
  };
  const morph = (mods: ('LSHIFT' | 'RSHIFT' | 'LCTRL')[]): Binding => ({
    kind: 'mod_morph',
    mods,
    default: kp(','),
    morphed: kp(','),
  });

  it('shows on a key, and on both parts of a morph another modifier changes', () => {
    expect(hints(morph(['LCTRL']))).toEqual(['<', '<']);
  });

  it('shows on neither part of a morph both Shifts change', () => {
    expect(hints(morph(['LSHIFT', 'RSHIFT']))).toEqual([',', ',']);
  });

  it('shows on the plain part of a morph one Shift changes, which the other still shifts', () => {
    expect(hints(morph(['RSHIFT']))).toEqual(['<', ',']);
  });
});

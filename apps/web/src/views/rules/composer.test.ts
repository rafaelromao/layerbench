import {
  analysisRun,
  analyze,
  bundledLayout,
  catalogRules,
  compileLayout,
  customCorpus,
  DEFAULT_SETTINGS,
  evaluate,
  getPreset,
  normalizeText,
  type RuleSet,
  readSavedRuleSet,
  simulate,
} from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { qwertyAsWritten } from '../../test/qwerty.js';
import {
  buildRule,
  COMPOSER_AGGREGATES,
  type ComposerState,
  coerceGlobal,
  NEW_COMPOSER,
  parseBounds,
  predicateLeaf,
} from './composer.js';
import { describeAggregate, describeSource, describeWhere } from './describe.js';
import { initialRulesState, removedBuiltIns, rulesReducer } from './reducer.js';

describe('predicate rows', () => {
  it('builds the leaf each type stands for', () => {
    expect(predicateLeaf({ type: 'same_hand', value: 'true' })).toEqual({ same_hand: true });
    expect(predicateLeaf({ type: 'same_finger', value: 'false' })).toEqual({ same_finger: false });
    expect(predicateLeaf({ type: 'row_delta_abs', value: '2' })).toEqual({ row_delta: { abs: 2 } });
    expect(predicateLeaf({ type: 'row_delta_abs_min', value: '2' })).toEqual({
      row_delta: { abs_min: 2 },
    });
    expect(predicateLeaf({ type: 'rank_delta', value: '1' })).toEqual({ rank_delta: { eq: 1 } });
    expect(predicateLeaf({ type: 'x_distance_min', value: '3.5' })).toEqual({
      x_distance: { min: 3.5 },
    });
    expect(predicateLeaf({ type: 'direction', value: 'outward' })).toEqual({
      direction: 'outward',
    });
    expect(predicateLeaf({ type: 'hand_pattern', value: 'aba' })).toEqual({ hand_pattern: 'aba' });
    expect(predicateLeaf({ type: 'finger_name', value: 'pinky' })).toEqual({
      finger_name: { in: ['pinky'] },
    });
    expect(predicateLeaf({ type: 'row', value: '1' })).toEqual({ row: { in: [1] } });
    expect(predicateLeaf({ type: 'key_kind', value: 'layer_tap' })).toEqual({
      key_kind: { in: ['layer_tap'] },
    });
    expect(predicateLeaf({ type: 'finger_height_preference', value: 'violated' })).toEqual({
      finger_height_preference: 'violated',
    });
  });

  it('drops a row whose value will not parse', () => {
    expect(predicateLeaf({ type: 'row_delta_abs', value: 'x' })).toBeNull();
    expect(predicateLeaf({ type: 'hand_pattern', value: '' })).toBeNull();
  });
});

describe('composing a rule', () => {
  const composer: ComposerState = {
    ...NEW_COMPOSER,
    id: 'my rule',
    label: 'My rule',
    family: 'bigram',
    predicates: [
      { type: 'same_hand', value: 'true' },
      { type: 'row_delta_abs', value: '2' },
    ],
    weight: '1.5',
  };

  it('names, shapes and weights the rule', () => {
    const rule = buildRule(composer);
    expect(rule.id).toBe('my-rule');
    expect(rule.label).toBe('My rule');
    expect(rule.ngram).toEqual({ n: 2, skip: 0 });
    expect(rule.where).toEqual({ all: [{ same_hand: true }, { row_delta: { abs: 2 } }] });
    expect(rule.score).toEqual({ weight: 1.5 });
    expect(rule.aggregate).toBe('percent_of_ngrams');
  });

  it('offers the share of the symbols, as the Layouts Doc counts SFB, and builds a rule with it', () => {
    expect(COMPOSER_AGGREGATES).toContain('percent_of_symbols');
    const rule = buildRule({ ...composer, aggregate: 'percent_of_symbols' });
    expect(rule.aggregate).toBe('percent_of_symbols');
    // A built-in rule counted that way is the one the catalog has, so a composed one reads the same.
    expect(catalogRules().find((r) => r.id === 'sfb')?.aggregate).toBe('percent_of_symbols');
  });

  it('falls back to a generated id and uses it as the label', () => {
    const rule = buildRule({ ...composer, id: '', label: '' });
    expect(rule.id).toMatch(/^custom_\d+$/);
    expect(rule.label).toBe(rule.id);
  });

  it('generates an id none of the set’s rules has', () => {
    expect(buildRule({ ...composer, id: '' }, ['sfb']).id).toBe('custom_1');
    // A set saved with composed rules has their ids, which a new one does not take again.
    expect(buildRule({ ...composer, id: '' }, ['custom_1', 'custom_3']).id).toBe('custom_2');
  });

  it('expands the weighted skip range', () => {
    expect(buildRule({ ...composer, skip: '1-3' }).ngram?.skip).toEqual([1, 2, 3]);
    expect(buildRule({ ...composer, skip: '2' }).ngram?.skip).toBe(2);
  });

  it('writes how high each finger prefers to be, as the scissors that come with the app do', () => {
    const rule = buildRule(composer);
    // The thumb is left to the engine, and the order is how the set's JSON shows it.
    expect(JSON.stringify(rule.params)).toBe(
      '{"finger_height_preference":{"middle":3,"ring":2,"pinky":1,"index":0}}',
    );
    const scissor = getPreset('layouts_doc').rules.find((r) => r.id === 'fsb');
    expect(JSON.stringify(scissor?.params)).toBe(JSON.stringify(rule.params));
    expect(rule.params?.finger_height_preference).not.toBe(
      buildRule(composer).params?.finger_height_preference,
    );
  });

  it('produces a rule the engine can actually evaluate', () => {
    const compiled = compileLayout(bundledLayout('qwerty')!);
    const text = 'the quick brown fox jumps over the lazy dog '.repeat(40);
    const stream = normalizeText(text, { caseMode: 'fold' });
    const sim = simulate(compiled, stream, { caseMode: 'fold', crossWord: 'reset' });
    const rule = buildRule({
      ...composer,
      predicates: [
        { type: 'same_hand', value: 'true' },
        { type: 'rank_delta', value: '1' },
      ],
    });
    const { results } = evaluate(sim.tables, compiled, {
      ...getPreset('layouts_doc'),
      rules: [rule],
    });
    expect(results).toHaveLength(1);
    expect(results[0].value).toBeGreaterThan(0);
    expect(results[0].items.length).toBeGreaterThan(0);
  });
});

describe('rule set editing', () => {
  const start = () => initialRulesState(getPreset('layouts_doc'), 'layouts_doc');
  /** Where a rule of the Layouts Doc set is in it: what an edit names. */
  const at = (id: string) => start().ruleSet.rules.findIndex((r) => r.id === id);

  it('disables and re-enables a rule', () => {
    let state = rulesReducer(start(), { type: 'toggleRule', index: at('sfb') });
    expect(state.ruleSet.rules.find((r) => r.id === 'sfb')?.enabled).toBe(false);
    expect(state.dirty).toBe(true);
    state = rulesReducer(state, { type: 'toggleRule', index: at('sfb') });
    expect(state.ruleSet.rules.find((r) => r.id === 'sfb')?.enabled).toBe(true);
  });

  it('removes a rule and offers it back', () => {
    const state = rulesReducer(start(), { type: 'removeRule', index: at('sfb') });
    expect(state.ruleSet.rules.some((r) => r.id === 'sfb')).toBe(false);
    expect(removedBuiltIns(state).map((r) => r.id)).toEqual(['sfb']);

    const restored = rulesReducer(state, { type: 'restoreRule', id: 'sfb' });
    expect(restored.ruleSet.rules.some((r) => r.id === 'sfb')).toBe(true);
    expect(removedBuiltIns(restored)).toEqual([]);
  });

  describe.each(['cyanophage', 'layouts_doc'])('restoring a rule from %s', (ref) => {
    it.each(['effort', 'hard_words'])('keeps the definition and result of %s', (id) => {
      const preset = getPreset(ref);
      const index = preset.rules.findIndex((rule) => rule.id === id);
      const state = initialRulesState(preset, ref);
      const removed = rulesReducer(state, { type: 'removeRule', index });
      const restored = rulesReducer(removed, { type: 'restoreRule', id });
      expect(restored.ruleSet.rules.find((rule) => rule.id === id)).toEqual(preset.rules[index]);

      const text = customCorpus('quick brown fingers type words '.repeat(4));
      function score(rules: RuleSet) {
        const { stream, options } = analysisRun(
          { ...DEFAULT_SETTINGS, corpus: text.id, rules },
          text,
        );
        return analyze(qwertyAsWritten(), stream, options).results.find((r) => r.id === id)?.value;
      }
      const saved = readSavedRuleSet({ ...restored.ruleSet, id: 'mine', name: 'Mine' });
      if (!saved.ok) throw new Error(saved.error);
      const original = score(preset);
      expect(original).toBeGreaterThan(0);
      expect(score(saved.ruleSet)).toBe(original);
    });
  });

  it('puts edited built-ins back independently and only once', () => {
    const preset = getPreset('cyanophage');
    let state = initialRulesState({ ...preset, id: 'mine' }, 'custom:mine');
    const index = (id: string) => state.ruleSet.rules.findIndex((r) => r.id === id);
    state = rulesReducer(state, { type: 'setBounds', index: index('effort'), value: '300, 500' });
    state = rulesReducer(state, { type: 'toggleRule', index: index('sfb') });
    const edited = state.ruleSet.rules;
    for (const id of ['effort', 'sfb']) {
      state = rulesReducer(state, { type: 'removeRule', index: index(id) });
    }
    for (const id of ['effort', 'sfb', 'effort']) {
      state = rulesReducer(state, { type: 'restoreRule', id });
      expect(state.ruleSet.rules.filter((r) => r.id === id)).toEqual([
        edited.find((r) => r.id === id),
      ]);
    }
  });

  it.each(['load', 'importJson'] as const)(
    'offers the catalog when a different set lacks a rule (%s)',
    (type) => {
      const preset = getPreset('cyanophage');
      const index = preset.rules.findIndex((r) => r.id === 'effort');
      const removed = rulesReducer(initialRulesState(preset, 'cyanophage'), {
        type: 'removeRule',
        index,
      });
      const ruleSet = { ...getPreset('layouts_doc'), id: 'other', rules: [] };
      const other = rulesReducer(removed, { type, ruleSet, ref: 'custom:other' });
      const restored = rulesReducer(other, { type: 'restoreRule', id: 'effort' });
      expect(restored.ruleSet.rules).toEqual([catalogRules().find((r) => r.id === 'effort')]);
    },
  );

  it('edits bands, and an empty list drops them entirely', () => {
    let state = rulesReducer(start(), { type: 'setBounds', index: at('sfb'), value: '1, 2, 3' });
    expect(state.ruleSet.rules.find((r) => r.id === 'sfb')?.bands?.bounds).toEqual([1, 2, 3]);
    state = rulesReducer(state, { type: 'setBounds', index: at('sfb'), value: '' });
    expect(state.ruleSet.rules.find((r) => r.id === 'sfb')?.bands).toBeUndefined();
  });

  it('keeps the names of the bands while they reach every category, and drops them when they do not', () => {
    const bandsOf = (id: string, s: ReturnType<typeof start>) =>
      s.ruleSet.rules.find((r) => r.id === id)?.bands;
    // SFB has no names of its own, the nine by position, whatever bounds it is given.
    const setSfb = (value: string) =>
      rulesReducer(start(), { type: 'setBounds', index: at('sfb'), value });
    expect(bandsOf('sfb', start())?.labels).toBeUndefined();
    expect(bandsOf('sfb', setSfb('0.5, 0.6, 0.7'))?.labels).toBeUndefined();
    // Hand balance has its own: the Doc's three categories, kept while they reach every category,
    // so its two bounds moved, or one fewer, keep the list of three names, and a third bound makes
    // a fourth category, which the list has no name for.
    const setHand = (value: string) =>
      rulesReducer(start(), { type: 'setBounds', index: at('hand_balance'), value });
    const hand = ['even', 'leans', 'heavy'];
    expect(bandsOf('hand_balance', start())?.labels).toEqual(hand);
    expect(bandsOf('hand_balance', setHand('3, 6'))?.labels).toEqual(hand);
    // Fewer bounds are the first names of the list, as the standard ones would be.
    expect(bandsOf('hand_balance', setHand('6'))?.labels).toEqual(hand);
    expect(bandsOf('hand_balance', setHand('3, 6, 9'))?.labels).toBeUndefined();
    expect(bandsOf('hand_balance', setHand('3, 6, 9'))?.bounds).toHaveLength(3);
  });

  it('reads each global with its own type', () => {
    expect(coerceGlobal('skip_weights', '0.5, 0.25')).toEqual({ skip_weights: [0.5, 0.25] });
    expect(coerceGlobal('lsb_adjacent_u', '2.5')).toEqual({ lsb_adjacent_u: 2.5 });
    expect(coerceGlobal('lsb_adjacent_u', 'nonsense')).toEqual({ lsb_adjacent_u: 2.0 });
    expect(coerceGlobal('top_items', '20')).toEqual({ top_items: 20 });
    expect(coerceGlobal('space_per_word_in_keystrokes', 'true')).toEqual({
      space_per_word_in_keystrokes: true,
    });
    expect(coerceGlobal('untyped_in_keystrokes', 'true')).toEqual({ untyped_in_keystrokes: true });
    expect(coerceGlobal('untyped_in_keystrokes', 'false')).toEqual({
      untyped_in_keystrokes: false,
    });
    expect(coerceGlobal('universe', 'with_space')).toEqual({ universe: 'with_space' });
  });

  it('reads a number that will not parse as the global has it by default', () => {
    expect(coerceGlobal('lsb_adjacent_u', '')).toEqual({ lsb_adjacent_u: 2 });
    expect(coerceGlobal('lsb_semi_adjacent_u', '')).toEqual({ lsb_semi_adjacent_u: 3.5 });
    expect(coerceGlobal('top_items', 'many')).toEqual({ top_items: 12 });
  });

  it('turns the composite score on and off', () => {
    const state = rulesReducer(start(), { type: 'toggleScore' });
    expect(state.ruleSet.score_enabled).toBe(true);
  });

  it('appends a composed rule and announces it', () => {
    const state = rulesReducer(
      { ...start(), composer: { ...NEW_COMPOSER, id: 'mine' } },
      { type: 'composerAddRule' },
    );
    expect(state.ruleSet.rules.at(-1)?.id).toBe('mine');
    expect(state.notice).toBe('Rule mine added');
    // The form resets, ready for the next one.
    expect(state.composer).toEqual(NEW_COMPOSER);
  });

  it('does not add a rule whose id the set has, and says which rule has it', () => {
    const composed = { ...NEW_COMPOSER, id: 'sfb', label: 'Mine' };
    const state = rulesReducer({ ...start(), composer: composed }, { type: 'composerAddRule' });
    expect(state.ruleSet).toEqual(start().ruleSet);
    expect(state.composerError).toBe(
      'Not added: the set has a rule sfb already (Same finger bigrams). Give this one another id.',
    );
    expect(state.notice).toBeNull();
    expect(state.dirty).toBe(false);
    // The form keeps what was entered, and a new id clears the message.
    expect(state.composer).toEqual(composed);
    const renamed = rulesReducer(state, { type: 'composerChange', patch: { id: 'mine' } });
    expect(renamed.composerError).toBeNull();
    expect(rulesReducer(renamed, { type: 'composerAddRule' }).ruleSet.rules.at(-1)?.id).toBe(
      'mine',
    );
  });

  it('compares the id as it is written into the rule', () => {
    const added = rulesReducer(
      { ...start(), composer: { ...NEW_COMPOSER, id: 'my rule' } },
      { type: 'composerAddRule' },
    );
    expect(added.ruleSet.rules.at(-1)?.id).toBe('my-rule');
    const again = rulesReducer(
      { ...added, composer: { ...NEW_COMPOSER, id: 'My Rule' } },
      { type: 'composerAddRule' },
    );
    expect(again.ruleSet.rules).toHaveLength(added.ruleSet.rules.length);
    expect(again.composerError).toMatch(/^Not added: the set has a rule my-rule already/);
    // A set loaded starts with no message.
    const loaded = rulesReducer(again, { type: 'load', ruleSet: start().ruleSet, ref: 'x' });
    expect(loaded.composerError).toBeNull();
  });

  it('gives a composed rule with no id one the set does not have', () => {
    const custom = rulesReducer(start(), { type: 'composerAddRule' });
    expect(custom.ruleSet.rules.at(-1)?.id).toBe('custom_1');
    const next = rulesReducer(custom, { type: 'composerAddRule' });
    expect(next.ruleSet.rules.at(-1)?.id).toBe('custom_2');
    expect(next.composerError).toBeNull();
  });

  it('says which rules of a saved set were given an id, until each is removed or the set saved', () => {
    const [a, b] = [
      { from: 'custom_1', to: 'custom_2' },
      { from: 'custom_1', to: 'custom_3', label: 'Mine' },
    ];
    const ruleSet = {
      globals: {},
      rules: ['custom_1', 'custom_2', 'custom_3'].map((id) => ({ id })),
    };
    const loaded = rulesReducer(start(), {
      type: 'load',
      ruleSet,
      ref: 'custom:x',
      renumbered: [a, b],
    });
    expect(start().renumbered).toEqual([]);
    expect(loaded.renumbered).toEqual([a, b]);
    expect(loaded.dirty).toBe(false);

    const removed = rulesReducer(loaded, { type: 'removeRule', index: 1 });
    expect(removed.renumbered).toEqual([b]);
    // One composed later takes the id left free: it was never another rule's.
    const composed = rulesReducer(removed, { type: 'composerAddRule' });
    expect(composed.ruleSet.rules.map((r) => r.id)).toContain('custom_2');
    expect(composed.renumbered).toEqual([b]);
    // Another rule, turned off or removed, changes none of it.
    expect(rulesReducer(loaded, { type: 'removeRule', index: 0 }).renumbered).toEqual([a, b]);
    expect(rulesReducer(loaded, { type: 'toggleRule', index: 1 }).renumbered).toEqual([a, b]);

    expect(rulesReducer(loaded, { type: 'saved', ref: 'custom:x' }).renumbered).toEqual([]);
    const other = getPreset('cyanophage');
    expect(rulesReducer(loaded, { type: 'importJson', ruleSet: other }).renumbered).toEqual([]);
    expect(
      rulesReducer(loaded, { type: 'load', ruleSet: other, ref: 'cyanophage' }).renumbered,
    ).toEqual([]);
  });

  it('changes and removes a rule by its place, so either of two of one id goes alone', () => {
    const preset = getPreset('layouts_doc');
    const sfb = at('sfb');
    const twice = initialRulesState(
      { ...preset, rules: [...preset.rules, { ...preset.rules[sfb], label: 'SFB again' }] },
      'custom:twice',
    );
    const again = twice.ruleSet.rules.length - 1;
    const off = rulesReducer(twice, { type: 'toggleRule', index: again });
    expect(off.ruleSet.rules[again].enabled).toBe(false);
    expect(off.ruleSet.rules[sfb].enabled).not.toBe(false);
    const bounded = rulesReducer(twice, { type: 'setBounds', index: again, value: '1, 2' });
    expect(bounded.ruleSet.rules[again].bands?.bounds).toEqual([1, 2]);
    expect(bounded.ruleSet.rules[sfb].bands).toEqual(preset.rules[sfb].bands);
    const weighed = rulesReducer(twice, { type: 'setWeight', index: again, value: '3' });
    expect(weighed.ruleSet.rules[again].score).toEqual({ weight: 3 });
    expect(weighed.ruleSet.rules[sfb].score).toEqual(preset.rules[sfb].score);
    const removed = rulesReducer(twice, { type: 'removeRule', index: again });
    expect(removed.ruleSet.rules).toEqual(preset.rules);
  });

  it('takes bounds as typed, even ones that do not ascend, for the page to name', () => {
    const state = rulesReducer(start(), { type: 'setBounds', index: at('sfb'), value: '5, 3, 1' });
    expect(state.ruleSet.rules[at('sfb')].bands?.bounds).toEqual([5, 3, 1]);
  });

  it('parses band bounds from a loose list', () => {
    expect(parseBounds('1, 2 3')).toEqual([1, 2, 3]);
    expect(parseBounds('   ')).toEqual([]);
  });
});

describe('describing a rule', () => {
  it('writes a predicate back out as text', () => {
    const sfb = catalogRules().find((r) => r.id === 'sfb')!;
    expect(describeWhere(sfb.where)).toContain('same_finger=true');
    expect(describeWhere(sfb.where)).toMatch(/^all\(/);
    expect(describeWhere(null)).toBe('');
  });

  it('says what a share is of when a rule counts over some n-grams alone', () => {
    const rules = catalogRules();
    const rolls = rules.find((r) => r.id === 'rolls')!;
    expect(describeAggregate(rolls)).toBe(
      'percent_of_ngrams of all(any_thumb=false none(any_key_kind="space"))',
    );
    expect(describeAggregate(rules.find((r) => r.id === 'sfb')!)).toBe('percent_of_symbols');
    expect(describeAggregate({ id: 'bare' })).toBe('percent_of_ngrams');
  });

  it('says what a rule reads', () => {
    const byId = (id: string) => catalogRules().find((r) => r.id === id)!;
    expect(describeSource(byId('sfb'))).toBe('n=2 skip=0');
    expect(describeSource(byId('layer_taps_per_100'))).toBe('stat=layer_taps_per_100');
    expect(describeSource(byId('same_hand_runs'))).toBe('run by hand');
    expect(describeSource(byId('finger_travel'))).toBe('travel continuous');
  });
});

import {
  analyze,
  bundledLayout,
  getPreset,
  type Layout,
  type RuleResult,
  type RuleSet,
} from '@layerbench/core';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { HELP, helpHref } from '../guide/help.js';
import { qwertyAsWritten } from '../test/qwerty.js';
import { MetricCard } from './MetricCard.js';

/** Words with every kind of pair and trigram a card lists on Qwerty. */
const TEXT = 'the quick brown fox jumps over the lazy dog; sad dread, wax on my free lips';

const resultsOf = (ruleSet: RuleSet, layout: Layout = qwertyAsWritten()): RuleResult[] =>
  analyze(layout, TEXT, { caseMode: 'fold', ruleSet }).results;

const resultOf = (id: string, ruleSet: RuleSet): RuleResult =>
  resultsOf(ruleSet).find((r) => r.id === id)!;

describe('a metric card’s ?', () => {
  it('opens what the card shows: what is counted, of what, and whose the bars are', async () => {
    const ruleSet = getPreset('layouts_doc');
    render(<MetricCard result={resultOf('redirect', ruleSet)} ruleSet={ruleSet} />);
    expect(screen.queryByText(/ends it/)).toBeNull();
    await userEvent.setup().click(screen.getByRole('button', { name: 'About Redirects' }));
    const dialog = within(screen.getByRole('dialog', { name: 'About Redirects' }));
    expect(dialog.getByText(/^One-handed trigram that changes direction/)).toBeInTheDocument();
    expect(
      dialog.getByText(/percentage of the trigrams typed by fingers alone/),
    ).toBeInTheDocument();
    expect(dialog.getByText(/counts for the finger that ends it/)).toBeInTheDocument();
  });

  it.each([
    ['layouts_doc', 'qwerty'],
    ['layouts_doc', 'magic-romak'],
    ['cyanophage', 'qwerty'],
    ['cyanophage', 'magic-romak'],
  ])('says what is on the card, and nothing that is not: %s, %s', async (preset, layout) => {
    const user = userEvent.setup();
    const ruleSet = getPreset(preset);
    const results = resultsOf(ruleSet, layout === 'qwerty' ? undefined : bundledLayout(layout)!);
    expect(results).toHaveLength(ruleSet.rules.length);
    for (const result of results) {
      const { container, unmount } = render(<MetricCard result={result} ruleSet={ruleSet} />);
      const card = within(container.querySelector('section') as HTMLElement);
      const expected = [
        'What it counts',
        'The number',
        container.querySelector('section .lb-band') && 'The badge',
        card.queryByRole('img') && 'The bars',
        card.queryAllByText(/^[LR]: \d/).length > 0 && 'L and R',
        card.queryAllByText(/^\d+: \d/).length > 0 && 'The numbers under it',
        container.querySelector('section .lb-items') && 'The list',
      ].filter(Boolean);
      await user.click(card.getByRole('button', { name: /^About / }));
      const parts = screen.getAllByRole('term').map((term) => term.textContent);
      expect(parts, result.id).toEqual(expected);
      for (const words of screen.getAllByRole('definition'))
        expect(words.textContent, result.id).toMatch(/\S.*\.$/);
      unmount();
    }
  });

  it('explains a rule composed in a set of one’s own, by what it reads', async () => {
    const preset = getPreset('layouts_doc');
    const composed = {
      id: 'custom_1',
      label: 'Left pairs',
      ngram: { n: 2 },
      where: { hand: 'L' },
    } as RuleSet['rules'][number];
    const ruleSet = { ...preset, id: 'mine', rules: [composed] };
    render(<MetricCard result={resultOf('custom_1', ruleSet)} ruleSet={ruleSet} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'About Left pairs' }));
    expect(screen.getByText('The pairs that match its rule.')).toBeInTheDocument();
  });

  it('is on the enlarged copy too, which stays as it was under it', async () => {
    const user = userEvent.setup();
    const ruleSet = getPreset('layouts_doc');
    render(<MetricCard result={resultOf('sfb', ruleSet)} ruleSet={ruleSet} />);
    await user.click(screen.getByRole('button', { name: 'Enlarge SFB - Same finger bigrams' }));
    const copy = screen.getByRole('dialog', { name: 'SFB - Same finger bigrams' });
    await user.click(within(copy).getByRole('button', { name: 'About SFB - Same finger bigrams' }));
    const about = screen.getByRole('dialog', { name: 'About SFB - Same finger bigrams' });
    await user.click(within(about).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: /^About/ })).toBeNull();
    expect(
      within(screen.getByRole('dialog')).getByRole('heading', {
        name: 'SFB - Same finger bigrams',
      }),
    ).toBeInTheDocument();
  });

  it('does not enlarge the card, nor does a click in what it opens', async () => {
    const user = userEvent.setup();
    const ruleSet = getPreset('layouts_doc');
    render(<MetricCard result={resultOf('sfb', ruleSet)} ruleSet={ruleSet} />);
    await user.click(screen.getByRole('button', { name: /^About/ }));
    await user.click(screen.getByText('What it counts'));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('leads on to the guide’s part on what a card shows, in a new tab', async () => {
    const ruleSet = getPreset('layouts_doc');
    render(<MetricCard result={resultOf('sfb', ruleSet)} ruleSet={ruleSet} />);
    await userEvent.setup().click(screen.getByRole('button', { name: /^About/ }));
    const link = within(screen.getByRole('dialog')).getByRole('link');
    expect(link).toHaveAttribute('href', helpHref(HELP.cardParts));
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('is of the last rule of its id that is on, and absent where there is none to read', async () => {
    const ruleSet = getPreset('layouts_doc');
    const result = resultOf('sfb', ruleSet);
    const sfb = ruleSet.rules.find((r) => r.id === 'sfb')!;
    const named = (description: string, enabled = true) => ({ ...sfb, description, enabled });
    const rules = [named('First.'), named('Last on.'), named('Off.', false)];
    const { unmount } = render(<MetricCard result={result} ruleSet={{ ...ruleSet, rules }} />);
    await userEvent.setup().click(screen.getByRole('button', { name: /^About/ }));
    expect(screen.getByText('Last on.')).toBeInTheDocument();
    unmount();
    for (const set of [undefined, { ...ruleSet, rules: [named('Off.', false)] }]) {
      const card = render(<MetricCard result={result} ruleSet={set} />);
      expect(screen.queryByRole('button', { name: /^About/ })).toBeNull();
      card.unmount();
    }
  });
});

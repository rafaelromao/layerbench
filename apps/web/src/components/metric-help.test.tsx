import { analyze, getPreset, type RuleResult, type RuleSet } from '@layerbench/core';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { qwertyAsWritten } from '../test/qwerty.js';
import { MetricCard } from './MetricCard.js';

/** Words with every kind of pair and trigram a card lists on Qwerty. */
const TEXT = 'the quick brown fox jumps over the lazy dog; sad dread, wax on my free lips';

const resultsOf = (ruleSet: RuleSet): RuleResult[] =>
  analyze(qwertyAsWritten(), TEXT, { caseMode: 'fold', ruleSet }).results;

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
});

import {
  analyze,
  getPreset,
  normalizeText,
  type Rule,
  type RuleResult,
  type RuleSet,
  ratingOf,
} from '@layerbench/core';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { rulerHelp } from '../guide/help.js';
import { qwertyAsWritten } from '../test/qwerty.js';
import { RATING_NAMES } from './format.js';
import { MetricCard } from './MetricCard.js';
import { SummaryStrip } from './SummaryStrip.js';

const KEYS = 'L1 (Repeat) → L0 (space / Numb) · same finger, LT';

const result: RuleResult = {
  id: 'sfb',
  label: 'Same finger bigrams',
  family: 'bigram',
  value: 1.4,
  unit: 'percent',
  band: { index: null, label: null, quality: 'neutral' },
  items: [{ label: '⟳␣', keys: [20, 21], percent: 0.2 }],
  per_finger: {},
  per_key: {},
  per_layer_key: {},
  key_scale: null,
  per_hand: {},
  breakdown: {},
  note: null,
  enabled: true,
  score_weight: 0,
  normalized: null,
};

describe('a metric card’s name', () => {
  it('has its code before it, on the card and enlarged', async () => {
    render(<MetricCard result={result} />);
    expect(screen.getByRole('heading', { name: 'SFB - Same finger bigrams' })).toBeInTheDocument();
    // The name is still its own text, apart from the code.
    expect(screen.getByText('Same finger bigrams')).toBeInTheDocument();
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Enlarge SFB - Same finger bigrams' }));
    expect(
      within(screen.getByRole('dialog')).getByRole('heading', {
        name: 'SFB - Same finger bigrams',
      }),
    ).toBeInTheDocument();
  });

  it('is alone for a metric with no code', () => {
    render(<MetricCard result={{ ...result, id: 'effort', label: 'Effort' }} />);
    expect(screen.getByRole('heading', { name: 'Effort' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enlarge Effort' })).toBeInTheDocument();
  });

  it('follows the name a rule set gives the metric, and is not said twice', () => {
    // The cyanophage rule set's own name for LSB.
    const { unmount } = render(
      <MetricCard result={{ ...result, id: 'lsb', label: 'Lat stretch bigrams (column pairs)' }} />,
    );
    expect(
      screen.getByRole('heading', { name: 'LSB - Lat stretch bigrams (column pairs)' }),
    ).toBeInTheDocument();
    unmount();
    render(<MetricCard result={{ ...result, label: 'SFBs (thumbs excluded)' }} />);
    expect(screen.getByRole('heading', { name: 'SFBs (thumbs excluded)' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Enlarge SFBs (thumbs excluded)' }),
    ).toBeInTheDocument();
  });
});

describe('a metric card’s sources', () => {
  /** The sources listed on the card, in order. */
  const sources = () =>
    within(screen.getByRole('list', { name: 'Sources', hidden: true })).getAllByRole('listitem', {
      hidden: true,
    });

  it('are those of the rule as the set it was counted on has it', () => {
    // A custom copy of the cyanophage-like set counts LSB as the playground does.
    const copy = { ...getPreset('cyanophage'), id: 'strict', name: 'Strict' };
    const lsb = { ...result, id: 'lsb', label: 'Lat stretch bigrams (column pairs)' };
    const { unmount } = render(<MetricCard result={lsb} ruleSet={copy} />);
    expect(sources()[0]).toHaveTextContent('the cyanophage-like definition');
    unmount();
    // With no set, the built-in rule's.
    render(<MetricCard result={lsb} />);
    expect(sources().some((li) => /cyanophage/.test(li.textContent ?? ''))).toBe(false);
  });

  it('are those of the last rule of its id that is on, where ids repeat', () => {
    const preset = getPreset('cyanophage');
    const own = preset.rules.find((r) => r.id === 'lsb');
    if (!own) throw new Error('lsb');
    const changed = 'Changed in this rule set: these sources are for the built-in rule.';
    const card = (added: Rule) => {
      const set = { ...preset, rules: [...preset.rules, added] };
      return render(<MetricCard result={{ ...result, id: 'lsb', label: 'LSB' }} ruleSet={set} />);
    };
    // A changed LSB after the preset's, both on: the last is the card's.
    const { unmount } = card({ ...own, where: null });
    expect(screen.getByText(changed)).toBeInTheDocument();
    unmount();
    // The same LSB turned off: the preset's, which is on, is the card's.
    card({ ...own, where: null, enabled: false });
    expect(screen.queryByText(changed)).toBeNull();
  });
});

describe('a metric card’s items', () => {
  it('names the keys of an item in its tooltip, which its label does not', () => {
    render(<MetricCard result={result} describeItem={() => KEYS} />);
    expect(screen.getByRole('button', { name: '⟳␣' })).toHaveAttribute('title', `⟳␣\n${KEYS}`);
    // The card itself stays as compact as it was.
    expect(screen.queryByText(KEYS)).toBeNull();
  });

  it('keeps them in the tooltip alone when the card is enlarged', async () => {
    render(<MetricCard result={result} describeItem={() => KEYS} />);
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Enlarge SFB - Same finger bigrams' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByRole('button', { name: '⟳␣' })).toHaveAttribute('title', `⟳␣\n${KEYS}`);
    expect(dialog.queryByText(KEYS)).toBeNull();
  });

  it('is the label alone where nothing describes the keys', () => {
    render(<MetricCard result={result} />);
    expect(screen.getByRole('button', { name: '⟳␣' })).toHaveAttribute('title', '⟳␣');
  });
});

describe('a metric card’s list of words', () => {
  /** Three words, each typed twice, as Hard words leaves out one typed once. */
  const TEXT = 'brown lazy salad brown lazy salad';

  /** The card of a rule of `ruleSet`, over what Qwerty types of the text. */
  const card = (id: string, ruleSet: RuleSet) => {
    const { results } = analyze(qwertyAsWritten(), TEXT, { caseMode: 'fold', ruleSet });
    const counted = results.find((r) => r.id === id);
    if (!counted) throw new Error(id);
    return render(<MetricCard result={counted} ruleSet={ruleSet} />);
  };

  /** Each row of the card's list, which its sources come after, as it reads: label and number. */
  const rows = (container = document.body) =>
    within(within(container).getAllByRole('list')[0])
      .getAllByRole('listitem')
      .map((li) => li.textContent);

  it('has each word’s effort per character, which is no percentage', () => {
    card('hard_words', getPreset('cyanophage'));
    expect(rows()).toEqual(['brown4.40', 'lazy2.75', 'salad0.400']);
  });

  it('has them so in a rule of any id that ranks words', () => {
    const preset = getPreset('cyanophage');
    const words = preset.rules.find((r) => r.id === 'hard_words');
    if (!words) throw new Error('hard_words');
    const own: Rule = { ...words, id: 'custom_1', label: 'My words' };
    card('custom_1', { ...preset, rules: [...preset.rules, own] });
    expect(rows()).toEqual(['brown4.40', 'lazy2.75', 'salad0.400']);
  });

  it('has them so on the enlarged card, and by the finger work of the Layouts Doc rules', async () => {
    card('hard_words', getPreset('layouts_doc'));
    const words = ['brown2.00', 'lazy1.75', 'salad0.484'];
    expect(rows()).toEqual(words);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Enlarge Hard words' }));
    expect(rows(screen.getByRole('dialog'))).toEqual(words);
  });

  it('is the only list with none: the keys of Effort, an effort too, and the pairs have shares', () => {
    const { unmount } = card('effort', getPreset('layouts_doc'));
    expect(rows()).toContain('z21.48%');
    for (const row of rows()) expect(row).toMatch(/\d%$/);
    unmount();
    card('sfb', getPreset('layouts_doc'));
    expect(rows().length).toBeGreaterThan(0);
    for (const row of rows()) expect(row).toMatch(/\d%$/);
  });
});

describe('the badge of Effort and SFB', () => {
  const rated = (id: string, goodness = 0.25): RuleResult => ({
    ...result,
    id,
    label:
      id === 'sfb' ? 'Same finger bigrams' : id === 'effort' ? 'Effort' : 'Same finger skipgrams',
    band: { index: 6, label: 'very_high', quality: 'bad', goodness },
  });

  it('leads to the guide’s ruler for the rule set, in a new tab', () => {
    render(<MetricCard result={rated('sfb')} ruler={rulerHelp('cyanophage')} />);
    const link = screen.getByRole('link', { name: /^Weak: how it is rated/ });
    expect(link).toHaveAttribute(
      'href',
      expect.stringMatching(/\/guide\/analyzing#the-cyanophage-like-rule-set$/),
    );
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveTextContent('Weak');
    // Which step of its own ruler that is, for whoever asks.
    expect(link).toHaveAttribute('title', expect.stringMatching(/^“very high” on its ruler\. /));
  });

  it('says which ruler it leads to: a preset’s own, or the general one for any other set', () => {
    for (const [set, section] of [
      ['layouts_doc', 'the-layouts-doc-rule-set'],
      ['cyanophage', 'the-cyanophage-like-rule-set'],
      ['custom:lenient', 'the-rulers'],
      [undefined, 'the-rulers'],
    ] as const) {
      expect(rulerHelp(set).section, String(set)).toBe(section);
    }
  });

  it('is the link’s own click: it does not enlarge the card', async () => {
    render(<MetricCard result={rated('sfb')} ruler={rulerHelp('layouts_doc')} />);
    const link = screen.getByRole('link', { name: /how it is rated/ });
    link.addEventListener('click', (e) => e.preventDefault());
    await userEvent.setup().click(link);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('is a plain pill on any other metric, and where no ruler is given', () => {
    const { rerender } = render(
      <MetricCard result={rated('sfs')} ruler={rulerHelp('layouts_doc')} />,
    );
    expect(screen.queryByRole('link', { name: /how it is rated/ })).toBeNull();
    expect(screen.getByText('Weak')).toHaveAttribute('title', '“very high” on its ruler');
    rerender(<MetricCard result={rated('effort')} />);
    expect(screen.queryByRole('link', { name: /how it is rated/ })).toBeNull();
  });

  it('has bars under it in the summary, more of them lit the better the number', () => {
    const goodness = [1, 0.75, 0.5, 0.25, 0];
    const ids = ['effort', 'sfb', 'sfs', 'lsb', 'fsb'];
    const { container } = render(
      <SummaryStrip results={ids.map((id, i) => rated(id, goodness[i]))} ids={ids} />,
    );
    const stats = [...container.querySelectorAll('.lb-stat')];
    expect(stats.map((s) => s.querySelector('.lb-band')?.textContent)).toEqual([
      'Great',
      'Good',
      'Fair',
      'Weak',
      'Poor',
    ]);
    expect(stats.map((s) => s.querySelectorAll('.lb-bar-lit').length)).toEqual([5, 4, 3, 2, 1]);
    // The badge says it: the bars are for the eye alone.
    for (const bars of container.querySelectorAll('.lb-rating-bars'))
      expect(bars).toHaveAttribute('aria-hidden', 'true');
  });

  it('sits beside the stat’s button in the summary, not inside it', async () => {
    const onSelect = vi.fn();
    render(
      <SummaryStrip
        results={[rated('effort', 0.5), rated('sfb'), rated('sfs')]}
        ids={['effort', 'sfb', 'sfs']}
        onSelect={onSelect}
        ruler={rulerHelp('layouts_doc')}
      />,
    );
    const links = screen.getAllByRole('link', { name: /how it is rated/ });
    // Effort and SFB have one; the third stat does not.
    expect(links.map((l) => l.textContent)).toEqual(['Fair', 'Weak']);
    const stat = screen.getByRole('button', { name: /^SFB/i });
    expect(stat.contains(links[1])).toBe(false);
    expect(links[1].closest('.lb-stat')).toBe(stat.closest('.lb-stat'));
    const user = userEvent.setup();
    await user.click(stat);
    expect(onSelect).toHaveBeenCalledWith('sfb');
    onSelect.mockClear();
    // A click on the link is the link's own: it selects nothing.
    links[1].addEventListener('click', (e) => e.preventDefault());
    await user.click(links[1]);
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe('the summary strip', () => {
  it.each(['layouts_doc', 'cyanophage'])('shows both hand metrics together in %s', (preset) => {
    const { results } = analyze(qwertyAsWritten(), 'ak', {
      caseMode: 'fold',
      ruleSet: getPreset(preset),
    });
    render(<SummaryStrip results={results} />);
    const balance = screen.getByText('Hand Δ').closest('li')!;
    expect(balance.nextElementSibling).toHaveTextContent('Total Δ');
    expect(balance.nextElementSibling).toHaveTextContent('Great');
    const total = results.find((r) => r.id === 'total_hand_balance')!;
    expect(total.label).toBe('Total Hand Balance');
    render(<MetricCard result={total} />);
    expect(screen.getByText('L: 50.0%')).toBeInTheDocument();
    expect(screen.getByText('R: 50.0%')).toBeInTheDocument();
  });

  it.each(['layouts_doc', 'cyanophage'])('shows both directional roll bands in %s', (preset) => {
    const { results } = analyze(
      qwertyAsWritten(),
      normalizeText('the quick brown fox jumps over the lazy dog; sad dread', { caseMode: 'fold' }),
      { caseMode: 'fold', ruleSet: getPreset(preset) },
    );
    render(<SummaryStrip results={results} />);
    for (const [id, label] of [
      ['roll_in', 'Inward'],
      ['roll_out', 'Outward'],
    ]) {
      const result = results.find((r) => r.id === id)!;
      const stat = screen.getByText(label).closest('.lb-stat') as HTMLElement;
      expect(result.band.label).not.toBeNull();
      expect(within(stat).getByText(RATING_NAMES[ratingOf(result.band)!])).toBeInTheDocument();
      const { container } = render(<MetricCard result={result} />);
      expect(within(container).getByText(RATING_NAMES[ratingOf(result.band)!])).toBeInTheDocument();
    }
  });

  it('shows Onehand as the one-hand rolls both ways, with its band', () => {
    const { results } = analyze(
      qwertyAsWritten(),
      normalizeText('the quick brown fox jumps over the lazy dog; sad dread', { caseMode: 'fold' }),
      { caseMode: 'fold', ruleSet: getPreset('layouts_doc') },
    );
    const onehand = results.find((r) => r.id === 'onehand')!;
    render(<SummaryStrip results={results} />);
    const stat = screen.getByText('Onehand').closest('.lb-stat') as HTMLElement;
    expect(within(stat).getByText(RATING_NAMES[ratingOf(onehand.band)!])).toBeTruthy();
  });
});

describe('a card that breaks its number down', () => {
  /** A usage result as the engine gives it: per-finger numbers filled for every n-gram rule. */
  const usage = (
    id: string,
    breakdown_by: RuleResult['breakdown_by'],
    breakdown: Record<string, number>,
  ): RuleResult => ({
    ...result,
    id,
    label: id,
    family: 'usage',
    value: 10,
    per_finger: { LP: 10, LR: 10, LM: 10, LI: 20, RI: 20, RM: 10, RR: 10, RP: 10 },
    per_hand: { L: 50, R: 50 },
    breakdown,
    breakdown_by,
  });

  /** The labels of the bars a card draws for its breakdown, in order. */
  const bars = (name: RegExp) =>
    within(screen.getByRole('img', { name })).getAllByText(/\S/, { selector: '.lb-bar-label' });

  it('draws rows as the board has them, top to thumb, each with its share, and no fingers', () => {
    render(
      <MetricCard
        result={usage('row_usage', 'row', { '-1': 10, 0: 43.4, 1: 25.9, 2: 18.7, 3: 2 })}
      />,
    );
    expect(bars(/by row/).map((b) => b.textContent)).toEqual([
      'Number',
      'Top',
      'Home',
      'Bottom',
      'Thumb',
    ]);
    expect(screen.getByText('25.9%')).toBeTruthy();
    expect(screen.queryByRole('img', { name: /per finger/i })).toBeNull();
    expect(screen.queryByText('LP')).toBeNull();
  });

  it('draws the columns a finger reaches, and the thumbs apart', () => {
    render(
      <MetricCard
        result={usage('column_usage', 'col', { 1: 14, 2: 21, 3: 23, 4: 22, 5: 9, thumb: 11 })}
      />,
    );
    expect(bars(/by column/).map((b) => b.textContent)).toEqual([
      'Pinky',
      'Ring',
      'Middle',
      'Index',
      'Inner',
      'Thumb',
    ]);
    expect(screen.queryByRole('img', { name: /per finger/i })).toBeNull();
  });

  it('names the layers as the layout does, or by their number when it gives no names', () => {
    const layers = usage('layer_distribution', 'layer', { 0: 94.4, 1: 5.6 });
    const { unmount } = render(<MetricCard result={layers} layerNames={['Base', 'Symbols']} />);
    expect(bars(/by layer/).map((b) => b.textContent)).toEqual(['Base', 'Symbols']);
    expect(screen.queryByRole('img', { name: /per finger/i })).toBeNull();
    unmount();
    render(<MetricCard result={layers} />);
    expect(bars(/by layer/).map((b) => b.textContent)).toEqual(['0', '1']);
  });

  it('draws a custom rule’s hands and key kinds by their names', () => {
    const { unmount } = render(
      <MetricCard result={usage('mine', 'hand', { L: 48, R: 50, both: 2 })} />,
    );
    expect(bars(/by hand/).map((b) => b.textContent)).toEqual(['Left', 'Right', 'Both']);
    unmount();
    render(<MetricCard result={usage('kinds', 'key_kind', { alpha: 90, layer_tap: 10 })} />);
    expect(bars(/by key kind/).map((b) => b.textContent)).toEqual(['alpha', 'layer_tap']);
  });

  it('leaves every other card its finger bars', () => {
    render(<MetricCard result={{ ...usage('sfb', undefined, {}), id: 'sfb' }} />);
    expect(screen.getByRole('img', { name: /per finger/i })).toBeTruthy();
    expect(screen.getByText('LP')).toBeTruthy();
  });
});

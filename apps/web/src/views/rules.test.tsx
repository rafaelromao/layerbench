import { getPreset } from '@layerbench/core';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { IndexedDbAdapter } from '../storage/indexeddb.js';
import { renderRoute, toastShown } from '../test/render.js';

let counter = 0;
const freshStorage = () => new IndexedDbAdapter(`layerbench-rules-${++counter}`);

/** The row of a rule, by the id printed under its name. */
function rowOf(id: string): HTMLElement {
  const row = [...document.querySelectorAll('tbody tr')].find((r) =>
    [...r.querySelectorAll('.font-mono')].some((el) => el.textContent === id),
  );
  if (!row) throw new Error(`no row for ${id}`);
  return row as HTMLElement;
}

/** The sources listed under a rule, in order. */
function sourcesOf(id: string): HTMLElement[] {
  return within(
    within(rowOf(id)).getByRole('list', { name: 'Sources', hidden: true }),
  ).getAllByRole('listitem', { hidden: true });
}

describe('Rules', () => {
  it('lists the built-in rules by family', async () => {
    renderRoute('/rules', { storage: freshStorage() });

    expect(await screen.findByText('Same finger bigrams')).toBeInTheDocument();
    expect(screen.getByText('Bigrams')).toBeInTheDocument();
    expect(screen.getByText('Layers')).toBeInTheDocument();
    expect(screen.getByText('Layer taps per 100 symbols')).toBeInTheDocument();
  });

  it('cites a source under every rule, leading with the definition in force', async () => {
    renderRoute('/rules?rules=cyanophage', { storage: freshStorage() });
    await screen.findByText('Same finger bigrams');

    const rows = [...document.querySelectorAll('tbody tr')];
    expect(rows.length).toBeGreaterThan(40);
    for (const row of rows) {
      expect(within(row as HTMLElement).getByText(/^Sources \(\d+\)$/)).toBeInTheDocument();
    }

    // cyanophage redefines full scissors, so its own source is cited first.
    const fsb = rows.find((r) => r.textContent?.includes('fsb')) as HTMLElement;
    const first = within(fsb).getAllByRole('link')[0];
    expect(first).toHaveTextContent('cyanophage layout playground');
    expect(first).toHaveAttribute('href', expect.stringContaining('cyanophage'));
  });

  it('cites what a preset changes under the rule it changes, and the Doc for what they share', async () => {
    renderRoute('/rules?rules=cyanophage', { storage: freshStorage() });
    await screen.findByText('Same finger bigrams');

    // SFB is divided by keystrokes and rated on the playground's ramp, not the Doc's thresholds,
    // and is still the Doc's same finger bigram.
    const sfb = sourcesOf('sfb');
    expect(sfb[0]).toHaveTextContent(
      /cyanophage keyboard layout playground — the cyanophage-like denominator/,
    );
    expect(sfb.some((li) => /128 \+ 6000 × share/.test(li.textContent ?? ''))).toBe(true);
    expect(sfb.some((li) => /§13\.4/.test(li.textContent ?? ''))).toBe(false);
    expect(sfb.some((li) => /Keyboard Layouts Doc.*§4\.1/.test(li.textContent ?? ''))).toBe(true);
    // A skipgram rule it changes only by its denominator cites that too.
    expect(sourcesOf('sfs')[0]).toHaveTextContent('the cyanophage-like denominator');
    // A rule it leaves alone cites the Doc alone.
    expect(sourcesOf('alternation').some((li) => /cyanophage/.test(li.textContent ?? ''))).toBe(
      false,
    );

    // What the set as a whole follows is listed with the set, and says where the methods differ.
    const set = screen.getByRole('list', { name: 'Rule set sources' });
    expect(
      within(set).getByRole('link', { name: 'cyanophage keyboard layout playground' }),
    ).toBeInTheDocument();
    expect(within(set).getByRole('link', { name: 'LayerBench metric glossary' })).toHaveAttribute(
      'href',
      expect.stringContaining('/guide/metrics#where-the-methods-differ'),
    );
  });

  it('cites the Doc’s thresholds for SFB under the Layouts Doc rules, and leads to how sources are used', async () => {
    renderRoute('/rules', { storage: freshStorage() });
    await screen.findByText('Same finger bigrams');

    const sfb = sourcesOf('sfb');
    expect(sfb[0]).toHaveTextContent('Genkey');
    // The set's own sources fold under a name of their own, apart from every rule's.
    expect(screen.getByText('Rule set sources (2)')).toBeInTheDocument();
    expect(sfb.some((li) => /§13\.4/.test(li.textContent ?? ''))).toBe(true);
    expect(
      within(screen.getByRole('list', { name: 'Rule set sources' })).getAllByRole('link'),
    ).toHaveLength(2);

    const row = rowOf('sfb');
    expect(
      within(row).getByRole('link', {
        name: /^How LayerBench uses its sources, help on implementation and attribution \(opens in a new tab\)$/,
      }),
    ).toHaveAttribute(
      'href',
      expect.stringContaining('/guide/metrics#implementation-and-attribution'),
    );
  });

  it('cites a saved copy of a preset as the preset, and a rule changed in it as the built-in rule', async () => {
    const storage = freshStorage();
    const preset = getPreset('cyanophage');
    await storage.put('rulesets', 'strict', {
      ...preset,
      id: 'strict',
      name: 'Strict',
      rules: preset.rules.map((r) =>
        r.id === 'redirect' ? { ...r, where: { all: [{ same_hand: true }] } } : r,
      ),
    });
    renderRoute('/rules?rules=custom:strict', { storage });
    await screen.findByText('Scissors (adjacent columns, 2 rows)');

    // Its LSB and SFB count as the cyanophage-like set's, and lead with what that set follows.
    expect(sourcesOf('lsb')[0]).toHaveTextContent('the cyanophage-like definition');
    expect(sourcesOf('sfb')[0]).toHaveTextContent('the cyanophage-like denominator');
    // Its redirect, changed here, cites the built-in rule's sources and says so.
    expect(
      within(rowOf('redirect')).getByText(
        'Changed in this rule set: these sources are for the built-in rule.',
      ),
    ).toBeInTheDocument();
    expect(sourcesOf('redirect').some((li) => /cyanophage/.test(li.textContent ?? ''))).toBe(false);
    // A custom set has no sources of its own as a whole.
    expect(screen.queryByRole('list', { name: 'Rule set sources', hidden: true })).toBeNull();
  });

  it('marks a rule a setting of the set changes, and cites the built-in rule for it', async () => {
    const user = userEvent.setup();
    renderRoute('/rules?rules=cyanophage', { storage: freshStorage() });
    await screen.findByText('Scissors (adjacent columns, 2 rows)');
    const changed = 'Changed in this rule set: these sources are for the built-in rule.';
    expect(within(rowOf('sfs_weighted')).queryByText(changed)).toBeNull();

    const weights = screen.getByLabelText('Skip weights');
    await user.clear(weights);
    await user.type(weights, '1, 1, 1');
    await user.tab();

    // The weighted skipgrams read the weights; the skipgrams one apart do not.
    expect(within(rowOf('sfs_weighted')).getByText(changed)).toBeInTheDocument();
    expect(sourcesOf('sfs_weighted').some((li) => /cyanophage/.test(li.textContent ?? ''))).toBe(
      false,
    );
    expect(within(rowOf('sfs')).queryByText(changed)).toBeNull();
    expect(sourcesOf('sfs')[0]).toHaveTextContent('the cyanophage-like denominator');
  });

  it('adds a composed rule to the set', async () => {
    const user = userEvent.setup();
    renderRoute('/rules', { storage: freshStorage() });
    await screen.findByText('Same finger bigrams');

    const form = document.getElementById('composer-form') as HTMLElement;
    await user.type(within(form).getByLabelText('Rule id'), 'my rule');
    await user.type(within(form).getByLabelText('Rule label'), 'My rule');
    await user.selectOptions(within(form).getByLabelText('Predicate 1 type'), 'same_finger');
    await user.click(within(form).getByRole('button', { name: 'Add rule to set' }));

    expect(await screen.findByText('My rule')).toBeInTheDocument();
    await toastShown(/^Rule my-rule added$/);
  });

  it('does not add a composed rule whose id the set has, and says which rule has it', async () => {
    const user = userEvent.setup();
    renderRoute('/rules', { storage: freshStorage() });
    await screen.findByText('Same finger bigrams');
    const rows = document.querySelectorAll('tbody tr').length;

    const form = document.getElementById('composer-form') as HTMLElement;
    await user.type(within(form).getByLabelText('Rule id'), 'sfb');
    await user.click(within(form).getByRole('button', { name: 'Add rule to set' }));

    expect(
      within(form).getByText(
        'Not added: the set has a rule sfb already (Same finger bigrams). Give this one another id.',
      ),
    ).toBeInTheDocument();
    expect(document.querySelectorAll('tbody tr')).toHaveLength(rows);
    expect(screen.queryByText('unsaved changes')).not.toBeInTheDocument();
    expect(within(form).getByLabelText('Rule id')).toHaveValue('sfb');
  });

  it('names bounds that do not ascend under their rule, and saves nothing until they do', async () => {
    const user = userEvent.setup();
    const storage = freshStorage();
    renderRoute('/rules', { storage });
    await screen.findByText('Same finger bigrams');

    const bounds = screen.getByLabelText('Band bounds for Same finger bigrams');
    await user.clear(bounds);
    await user.type(bounds, '5, 3, 1');
    await user.tab();
    const problem =
      'Same finger bigrams, bands.bounds[1]: bounds go up, each above the one before: 3 is not above 5';
    const problems = screen.getByRole('alert', { name: 'Problems to fix' });
    expect(problems).toHaveTextContent(
      'This rule set has 2 problems to fix before it can be saved',
    );
    expect(within(problems).getAllByRole('listitem')[0]).toHaveTextContent(problem);
    expect(within(rowOf('sfb')).getByText(problem)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save' }));
    await toastShown(/^Not saved: the set has 2 problems to fix, listed at the top of the page$/);
    expect(await storage.get('rulesets', 'my-rules')).toBeNull();
  });

  it('disables a rule and offers a removed one back', async () => {
    const user = userEvent.setup();
    renderRoute('/rules', { storage: freshStorage() });
    await screen.findByText('Same finger bigrams');

    const checkbox = screen.getByLabelText('Enable Same finger bigrams');
    expect(checkbox).toBeChecked();
    await user.click(checkbox);
    expect(checkbox).not.toBeChecked();

    await user.click(screen.getByLabelText('Remove Same finger bigrams'));
    await waitFor(() => expect(screen.queryByText('Same finger bigrams')).toBeNull());

    // A removed built-in can be put back.
    expect(screen.getByText('Removed built-ins')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '+ Same finger bigrams' }));
    expect(await screen.findByText('Same finger bigrams')).toBeInTheDocument();
  });

  it('switches presets from the picker', async () => {
    const user = userEvent.setup();
    const { currentSearch } = renderRoute('/rules', { storage: freshStorage() });
    await screen.findByText('Same finger bigrams');

    expect(
      within(screen.getByLabelText('Rule set')).queryByRole('option', { name: 'Keysolve-like' }),
    ).toBeNull();
    await user.selectOptions(screen.getByLabelText('Rule set'), 'cyanophage');

    await waitFor(() => expect(currentSearch()).toContain('rules=cyanophage'));
    expect(await screen.findByText('Scissors (adjacent columns, 2 rows)')).toBeInTheDocument();
  });

  it('saves the set with the custom name and edits of a restored built-in', async () => {
    const user = userEvent.setup();
    const storage = freshStorage();
    const preset = getPreset('cyanophage');
    await storage.put('rulesets', 'strict', {
      ...preset,
      id: 'strict',
      name: 'Strict',
      rules: preset.rules.map((r) => (r.id === 'effort' ? { ...r, label: 'Key costs' } : r)),
    });
    renderRoute('/rules?rules=custom:strict', { storage });
    await user.click(await screen.findByLabelText('Enable Key costs'));
    await user.click(screen.getByLabelText('Remove Key costs'));
    await user.click(screen.getByRole('button', { name: '+ Key costs' }));
    expect(screen.getByLabelText('Enable Key costs')).not.toBeChecked();

    const name = screen.getByLabelText('Rule set name');
    await user.clear(name);
    await user.type(name, 'Mine');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await toastShown(/^Saved rule set mine$/);
    await waitFor(() => expect(screen.getByLabelText('Rule set')).toHaveValue('custom:mine'));
    const stored = await storage.get('rulesets', 'mine');
    expect(stored?.doc.name).toBe('Mine');
    expect(stored?.doc.rules).toContainEqual(
      expect.objectContaining({ id: 'effort', label: 'Key costs', enabled: false, scale: 577 }),
    );
  });

  it('reports a rule set that cannot be read', async () => {
    const user = userEvent.setup();
    renderRoute('/rules', { storage: freshStorage() });
    await screen.findByText('Same finger bigrams');

    // A doubled brace is how this helper types a literal one.
    await user.type(screen.getByLabelText('Rule set JSON'), '{{"name":"broken"}');
    await user.click(screen.getByRole('button', { name: 'Import (replace current)' }));

    expect(await screen.findByText(/rules list/)).toBeInTheDocument();
  });

  it('does not import a rule set with two rules of one id, whatever the id', async () => {
    const user = userEvent.setup();
    renderRoute('/rules', { storage: freshStorage() });
    await screen.findByText('Same finger bigrams');

    // Pasted, as typing it would read its brackets as keys.
    await user.click(screen.getByLabelText('Rule set JSON'));
    await user.paste('{"rules":[{"id":"custom_1"},{"id":"custom_1"}]}');
    await user.click(screen.getByRole('button', { name: 'Import (replace current)' }));

    expect(
      await screen.findByText(/"custom_1" is the id of rules\[0\] already/),
    ).toBeInTheDocument();
    expect(screen.getByText('Same finger bigrams')).toBeInTheDocument();
    expect(screen.queryByRole('note', { name: 'Rules given a new id' })).not.toBeInTheDocument();
  });
});

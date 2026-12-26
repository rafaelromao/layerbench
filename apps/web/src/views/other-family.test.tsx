import { allPresets, getPreset, type Rule } from '@layerbench/core';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { useSession } from '../state/session.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { renderRoute } from '../test/render.js';

afterEach(() => {
  useSession.setState({ hiddenFamilies: [] });
});

/**
 * Storage holding the Layouts Doc set saved as `others`, with Repeated keys of the family Other and
 * SFB distance of none, which the engine reports as Other. Both give a number, so Compare keeps
 * their rows.
 */
async function withOthers(): Promise<MemoryStorage> {
  const preset = getPreset('layouts_doc');
  const storage = new MemoryStorage();
  const rules = preset.rules.map((rule): Rule => {
    if (rule.id === 'repeats') return { ...rule, family: 'other' };
    if (rule.id === 'sfb_distance') {
      const { family: _, ...rest } = rule;
      return rest;
    }
    return rule;
  });
  await storage.put('rulesets', 'others', { ...preset, id: 'others', name: 'Others', rules });
  return storage;
}

/** The Show group: the box for each family of numbers, and All. */
const showGroup = () => screen.getByRole('group', { name: 'Show' });

/** The names of the Show group's boxes, in order. */
const boxNames = () =>
  within(showGroup())
    .getAllByRole('checkbox')
    .map((box) => box.closest('label')?.textContent ?? '');

/** The headings of the families of numbers in Analyze, in order. */
const familyHeadings = () =>
  Array.from(
    showGroup().parentElement?.querySelectorAll(':scope > section > h2') ?? [],
    (h) => h.textContent,
  );

describe('Numbers of the family Other', () => {
  it('have their cards under an Other heading in Analyze, and a box in Show', async () => {
    renderRoute('/analyze?layout=qwerty&sample=10000&rules=custom:others', {
      storage: await withOthers(),
    });

    const heading = await screen.findByRole(
      'heading',
      { level: 2, name: 'Other' },
      { timeout: 20_000 },
    );
    const section = heading.closest('section') as HTMLElement;
    expect(section.querySelector('#metric-repeats')).not.toBeNull();
    expect(section.querySelector('#metric-sfb_distance')).not.toBeNull();
    expect(familyHeadings().slice(-2)).toEqual(['Layers', 'Other']);
    expect(boxNames().slice(-2)).toEqual(['Layers', 'Other']);
    expect(within(showGroup()).getByRole('checkbox', { name: 'Other' })).toBeChecked();
  });

  it('are hidden in Analyze by unticking Other, which stays there to show them again', async () => {
    const user = userEvent.setup();
    renderRoute('/analyze?layout=qwerty&sample=10000&rules=custom:others', {
      storage: await withOthers(),
    });
    await waitFor(() => expect(document.getElementById('metric-repeats')).not.toBeNull(), {
      timeout: 20_000,
    });

    await user.click(within(showGroup()).getByRole('checkbox', { name: 'Other' }));
    expect(screen.queryByRole('heading', { level: 2, name: 'Other' })).not.toBeInTheDocument();
    expect(document.getElementById('metric-repeats')).toBeNull();
    expect(document.getElementById('metric-sfb_distance')).toBeNull();
    expect(document.getElementById('metric-sfb')).not.toBeNull();
    expect(within(showGroup()).getByRole('checkbox', { name: 'Other' })).not.toBeChecked();
  });

  it('kept hidden from before, are said to be hidden in Analyze', async () => {
    useSession.setState({ hiddenFamilies: ['other'] });
    renderRoute('/analyze?layout=qwerty&sample=10000&rules=custom:others', {
      storage: await withOthers(),
    });
    await waitFor(() => expect(document.getElementById('metric-sfb')).not.toBeNull(), {
      timeout: 20_000,
    });

    const group = showGroup();
    expect(within(group).getByRole('checkbox', { name: 'Other' })).not.toBeChecked();
    const all = within(group).getByRole('checkbox', { name: 'All' }) as HTMLInputElement;
    expect(all.checked).toBe(false);
    expect(all.indeterminate).toBe(true);
    expect(screen.queryByRole('heading', { level: 2, name: 'Other' })).not.toBeInTheDocument();
    expect(familyHeadings()).not.toContain('Other');
  });
  it('kept hidden from before, are said to be hidden in Compare, which shows them again', async () => {
    const user = userEvent.setup();
    useSession.setState({ hiddenFamilies: ['other'] });
    renderRoute('/compare?layout=qwerty&b=colemak&sample=10000&rules=custom:others', {
      storage: await withOthers(),
    });
    const table = await screen.findByRole(
      'region',
      { name: 'Metric comparison' },
      { timeout: 25_000 },
    );
    expect(within(table).getByText('Same finger bigrams')).toBeInTheDocument();

    const other = within(showGroup()).getByRole('checkbox', { name: 'Other' });
    expect(other).not.toBeChecked();
    const all = within(showGroup()).getByRole('checkbox', { name: 'All' }) as HTMLInputElement;
    expect(all.indeterminate).toBe(true);
    expect(within(table).queryByText('Repeated keys')).not.toBeInTheDocument();
    expect(within(table).queryByText('SFB distance')).not.toBeInTheDocument();

    await user.click(other);
    expect(within(table).getByText('Repeated keys')).toBeInTheDocument();
    expect(within(table).getByText('SFB distance')).toBeInTheDocument();
  }, 60_000);
});

/** The boxes Show draws when no number is of the family Other: All and the six, as before. */
const SEVEN = ['All', 'Bigrams', 'Skipgrams', 'Trigrams', 'Usage', 'Effort', 'Layers'];

describe('A bundled rule set', () => {
  it('names a family other than Other for every rule', () => {
    const sets = allPresets();
    expect(sets).not.toHaveLength(0);
    for (const set of sets) {
      for (const rule of set.rules)
        expect(rule.family ?? 'other', `${set.id}.${rule.id}`).not.toBe('other');
    }
  });

  it("leaves Analyze as it was: six families, seven boxes, in today's columns", async () => {
    renderRoute('/analyze?layout=qwerty&sample=10000', { storage: new MemoryStorage() });
    await waitFor(() => expect(document.getElementById('metric-sfb')).not.toBeNull(), {
      timeout: 20_000,
    });

    expect(boxNames()).toEqual(SEVEN);
    expect(showGroup()).toHaveClass(
      'grid-cols-2 min-[360px]:grid-cols-3 sm:grid-cols-4 lg:grid-cols-7',
    );
    expect(showGroup()).not.toHaveClass('lg:grid-cols-8');
    const headings = familyHeadings();
    expect(headings).toEqual(['Bigrams', 'Skipgrams', 'Trigrams', 'Usage', 'Effort', 'Layers']);
    for (const card of document.querySelectorAll('section[id^="metric-"]')) {
      const family = card.parentElement?.closest('section')?.querySelector(':scope > h2');
      expect(headings, card.id).toContain(family?.textContent);
    }
  });

  it("leaves Compare's boxes as they were", async () => {
    renderRoute('/compare?layout=qwerty&b=colemak&sample=10000', { storage: new MemoryStorage() });
    const table = await screen.findByRole(
      'region',
      { name: 'Metric comparison' },
      { timeout: 25_000 },
    );
    expect(within(table).getByText('Same finger bigrams')).toBeInTheDocument();
    expect(boxNames()).toEqual(SEVEN);
  }, 60_000);
});

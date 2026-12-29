import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { useSession } from '../state/session.js';
import { FamilyFilter } from './FamilyFilter.js';

afterEach(() => {
  useSession.setState({ hiddenFamilies: [] });
});

function box(name: string): HTMLInputElement {
  const group = screen.getByRole('group', { name: 'Show' });
  return within(group).getByRole('checkbox', { name }) as HTMLInputElement;
}

describe('which sections of numbers are shown', () => {
  it('hides and shows one family, and keeps the choice in this browser', async () => {
    const user = userEvent.setup();
    render(<FamilyFilter numbers={[]} />);

    await user.click(box('Trigrams'));
    expect(box('Trigrams')).not.toBeChecked();
    expect(useSession.getState().hiddenFamilies).toEqual(['trigram']);
    expect(JSON.parse(localStorage.getItem('layerbench:session') ?? '{}').state).toMatchObject({
      hiddenFamilies: ['trigram'],
    });

    await user.click(box('Trigrams'));
    expect(useSession.getState().hiddenFamilies).toEqual([]);
  });

  it('selects and unselects every family at once, and shows when only some are chosen', async () => {
    const user = userEvent.setup();
    render(<FamilyFilter numbers={[]} />);
    expect(box('All')).toBeChecked();

    await user.click(box('Bigrams'));
    expect(box('All')).not.toBeChecked();
    expect(box('All').indeterminate).toBe(true);

    await user.click(box('All'));
    expect(box('All')).toBeChecked();
    expect(box('Bigrams')).toBeChecked();

    await user.click(box('All'));
    expect(box('All').indeterminate).toBe(false);
    for (const name of ['Bigrams', 'Skipgrams', 'Trigrams', 'Usage', 'Effort', 'Layers']) {
      expect(box(name)).not.toBeChecked();
    }
  });

  const SIX = ['bigram', 'skipgram', 'trigram', 'usage', 'effort', 'layer'];
  const SEVEN = [...SIX, 'other'];
  const sorted = (families: readonly string[]) => [...families].sort();

  // All stands for the boxes drawn: the six, and Other where a number is of that family. It never
  // reads as ticked with a box drawn unticked, nor partly ticked for a box the page does not draw,
  // and a click shows or hides those boxes' families and no other.
  it.each([
    { boxes: 'six', hidden: 'nothing', other: false, kept: [], all: 'ticked', after: SIX },
    { boxes: 'six', hidden: 'Other', other: false, kept: ['other'], all: 'ticked', after: SEVEN },
    { boxes: 'six', hidden: 'the six', other: false, kept: SIX, all: 'clear', after: [] },
    {
      boxes: 'six',
      hidden: 'all seven',
      other: false,
      kept: SEVEN,
      all: 'clear',
      after: ['other'],
    },
    { boxes: 'seven', hidden: 'nothing', other: true, kept: [], all: 'ticked', after: SEVEN },
    {
      boxes: 'seven',
      hidden: 'Other',
      other: true,
      kept: ['other'],
      all: 'partly ticked',
      after: [],
    },
    { boxes: 'seven', hidden: 'the six', other: true, kept: SIX, all: 'partly ticked', after: [] },
    { boxes: 'seven', hidden: 'all seven', other: true, kept: SEVEN, all: 'clear', after: [] },
  ])(
    'with $boxes family boxes and $hidden hidden, All reads $all, and a click acts on those boxes',
    async ({ other, kept, all, after }) => {
      const user = userEvent.setup();
      useSession.setState({ hiddenFamilies: [...kept] });
      render(
        <FamilyFilter
          numbers={other ? [{ family: 'bigram' }, { family: 'other' }] : [{ family: 'bigram' }]}
        />,
      );

      const group = screen.getByRole('group', { name: 'Show' });
      expect(within(group).queryByRole('checkbox', { name: 'Other' }) !== null).toBe(other);
      expect(group).toHaveClass(
        `grid-cols-2 min-[360px]:grid-cols-3 sm:grid-cols-4 ${other ? 'lg:grid-cols-8' : 'lg:grid-cols-7'}`,
      );
      expect(group).not.toHaveClass(other ? 'lg:grid-cols-7' : 'lg:grid-cols-8');
      expect(box('All').checked).toBe(all === 'ticked');
      expect(box('All').indeterminate).toBe(all === 'partly ticked');

      await user.click(box('All'));
      expect(sorted(useSession.getState().hiddenFamilies)).toEqual(sorted(after));
    },
  );
});

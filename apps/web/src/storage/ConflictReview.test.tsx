import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useToasts } from '../state/toasts.js';
import { useSync } from './auto-sync.js';
import { ConflictReview } from './ConflictReview.js';
import type { Conflict, CopiedUp } from './syncing.js';

const conflict: Conflict = {
  collection: 'layouts',
  id: 'mine',
  name: 'Mine',
  mine: { doc: { name: 'Mine' }, updatedAt: '' },
  theirs: null,
};

/** What an attempt found: these conflicts, with the dialog asked for. */
const found = (...conflicts: Conflict[]) =>
  useSync.setState({
    reviewing: true,
    last: { copied: 0, current: 0, taken: 0, failed: [], removed: [], conflicts } as CopiedUp,
  });

const initial = useSync.getState();
afterEach(() => {
  useSync.setState(initial, true);
  useToasts.setState({ toasts: [] });
});

describe('The dialog that settles conflicts', () => {
  it('is fetched once there is a conflict, and stays from then on', async () => {
    const load = vi.fn(async () => () => <p>the dialog</p>);
    render(<ConflictReview load={load} />);
    act(() => found());
    expect(load).not.toHaveBeenCalled();

    act(() => found(conflict));
    expect(await screen.findByText('the dialog')).toBeInTheDocument();
    // Settled, it closes itself and gives the focus back: it is not taken away with the conflict.
    act(() => found());
    act(() => found(conflict));
    expect(screen.getByText('the dialog')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('says so where it cannot be fetched, leaves the page as it is, and is asked for again', async () => {
    const load = vi
      .fn<() => Promise<() => React.JSX.Element>>()
      .mockRejectedValueOnce(new Error('gone'))
      .mockResolvedValue(() => <p>the dialog</p>);
    render(<ConflictReview load={load} />);
    act(() => found(conflict));
    await waitFor(() =>
      expect(useToasts.getState().toasts.map((t) => t.text)).toEqual([
        'The dialog to choose between two versions could not be loaded. Both are kept: reload the page to choose.',
      ]),
    );
    expect(useSync.getState().reviewing).toBe(false);
    expect(load).toHaveBeenCalledTimes(1);

    act(() => useSync.setState({ reviewing: true }));
    expect(await screen.findByText('the dialog')).toBeInTheDocument();
  });
});

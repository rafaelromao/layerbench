import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { useSession } from '../state/session.js';
import { openEdit } from '../test/analyze-editing.js';
import { setPointerKind, setViewportWidth } from '../test/setup.js';

const summary = () => screen.getByRole('list', { name: 'Summary metrics' });
const item = (name: RegExp) => within(summary()).getByRole('button', { name });
const popup = () => screen.getByRole('dialog');
const metrics = () => within(popup()).queryByRole('group', { name: 'Metrics' });
const step = (name: 'Next metric' | 'Previous metric') =>
  within(popup()).getByRole('button', { name });
const title = () => within(popup()).getAllByRole('heading')[0];

describe('the numbers of Analyze on a phone', () => {
  beforeEach(() => {
    setPointerKind('touch');
    setViewportWidth(390);
  });

  it('are the Summary, with no list of every number under it', async () => {
    await openEdit();
    expect(screen.queryByRole('button', { name: 'Numbers' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Enlarge / })).toBeNull();
    expect(screen.getByText('Tap a number for its details.')).toBeInTheDocument();
    for (const button of within(summary()).getAllByRole('button'))
      expect(button).toHaveAttribute('aria-haspopup', 'dialog');
  }, 60_000);

  it('open an item in a popup, with a navigator between its metrics', async () => {
    const user = userEvent.setup();
    await openEdit();
    await user.click(item(/^SFB/));
    expect(title()).toHaveTextContent(/^SFB - Same finger bigrams/);
    expect(metrics()).toHaveTextContent('1 / 5');
    expect(step('Previous metric')).toHaveAttribute('aria-disabled', 'true');

    await user.click(step('Next metric'));
    expect(title()).toHaveTextContent(/^SFB distance/);
    expect(metrics()).toHaveTextContent('2 / 5');
    await user.keyboard('{ArrowLeft}');
    expect(metrics()).toHaveTextContent('1 / 5');

    // Opened again, or on another item, it starts at that item's own.
    await user.click(step('Next metric'));
    await user.click(within(popup()).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(item(/^Rolls/));
    expect(metrics()).toHaveTextContent('1 / 2');
  }, 60_000);

  it('have no navigator for an item with one metric', async () => {
    const user = userEvent.setup();
    await openEdit();
    await user.click(item(/^Inward/));
    expect(title()).toHaveTextContent(/^Inward/);
    expect(metrics()).toBeNull();
  }, 60_000);

  it('close on a pair picked, which is outlined on the board', async () => {
    useSession.setState({ collapsedGroups: ['analyze.board'] });
    const user = userEvent.setup();
    await openEdit();
    await user.click(screen.getByRole('tab', { name: 'Layers' }));
    await user.click(item(/^SFB/));
    await user.click(popup().querySelector('.lb-items button') as HTMLElement);
    expect(screen.queryByRole('dialog')).toBeNull();
    // On the tab that has the board, and the board unfolded.
    expect(screen.getByRole('tab', { name: 'Board' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(document.querySelector('.lb-board-area')).toBeVisible());
    expect(screen.getByRole('button', { name: 'clear' })).toBeInTheDocument();
  }, 60_000);
});

describe('the numbers of Analyze at a desk', () => {
  it('stay on the page, where an item of the Summary leads to its card', async () => {
    const user = userEvent.setup();
    await openEdit();
    expect(screen.getByRole('button', { name: 'Numbers' })).toBeInTheDocument();
    await user.click(item(/^SFB/));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Enlarge SFB - Same finger bigrams' }),
    ).toBeInTheDocument();
  }, 60_000);
});

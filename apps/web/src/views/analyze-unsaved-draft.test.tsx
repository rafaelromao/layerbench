import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { useDraft } from '../state/draft.js';
import { freshStorage, key, seed } from '../test/analyze-editing.js';
import { holdNextCompression } from '../test/held-compression.js';
import { renderRoute } from '../test/render.js';

const QWERTY = '/analyze?layout=qwerty&corpus=en-general&sample=1000';

/** The key emptied, as it is named once it is. */
const EMPTIED = /^Key LHI: empty/;

const nav = () => screen.getByRole('navigation', { name: 'Main' });
const link = (name: string | RegExp) => within(nav()).getByRole('link', { name });
const left = () =>
  within(nav()).queryByRole('link', { name: /^Analyze.*unsaved changes to Qwerty/i });

/** Analyze on Qwerty with its `f` key emptied, that edit in the address, and nothing saved. */
async function edited(ref = 'qwerty', storage = freshStorage()) {
  const user = userEvent.setup();
  const route = renderRoute(QWERTY.replace('qwerty', ref), { storage });
  await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
  key('Key LHI: f').focus();
  await user.keyboard('{Delete}');
  await screen.findByRole('button', { name: EMPTIED });
  return { user, ...route };
}

const go = async (user: ReturnType<typeof userEvent.setup>, view: string) => {
  await user.click(link(view));
  await waitFor(() => expect(link(view)).toHaveAttribute('aria-current', 'page'));
};

/** The way back to Analyze opens the edit, still unsaved. */
async function comesBack(user: ReturnType<typeof userEvent.setup>, by: HTMLElement) {
  await user.click(by);
  await screen.findByRole('button', { name: EMPTIED });
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Qwerty');
  expect(screen.getByText('unsaved')).toBeInTheDocument();
}

describe('a layout left in Analyze with edits not saved', () => {
  it('is what Analyze opens again, from any view, each of which marks it', async () => {
    const { user } = await edited();
    // On the page it is on, its own mark says so.
    expect(left()).toBeNull();
    for (const view of ['Rules', 'Guide']) {
      await go(user, view);
      expect(left()).toBeInTheDocument();
    }
    await comesBack(user, left() as HTMLElement);
    expect(left()).toBeNull();
  }, 60_000);

  it('is kept when left before the address has its link', async () => {
    const link = holdNextCompression();
    onTestFinished(() => void vi.unstubAllGlobals());
    const { user, currentSearch } = await edited();
    expect(currentSearch()).toContain('local-draft');
    await go(user, 'Rules');
    link.release();
    await comesBack(user, left() as HTMLElement);
  }, 60_000);

  it('is what Rules analyzes with a set, on that set', async () => {
    const { user, currentSearch } = await edited();
    await go(user, 'Rules');
    await user.selectOptions(await screen.findByLabelText('Rule set'), 'cyanophage');
    await comesBack(user, await screen.findByRole('link', { name: 'Analyze with this set' }));
    expect(currentSearch()).toContain('rules=cyanophage');
  }, 60_000);

  it('is no longer once its edits are taken back', async () => {
    const { user } = await edited();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await screen.findByRole('button', { name: /^Key LHI: f/ });
    await go(user, 'Rules');
    expect(left()).toBeNull();
    expect(link('Analyze')).toBeInTheDocument();
  }, 60_000);

  it('can be cancelled once opened again, which Undo takes back', async () => {
    const { user, currentSearch } = await edited();
    await go(user, 'Rules');
    await comesBack(user, left() as HTMLElement);
    // Nothing of this opening to undo, and the layout as it was is not in the editor.
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await screen.findByRole('button', { name: /^Key LHI: f/ });
    expect(screen.queryByText('unsaved')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    await waitFor(() => expect(currentSearch()).toContain('layout=qwerty'));

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await screen.findByRole('button', { name: EMPTIED });
    expect(screen.getByText('unsaved')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
    // From here on it is as any other: the layout is in the editor, and Cancel gives it back at once.
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('button', { name: /^Key LHI: f/ })).toBeInTheDocument();
    expect(screen.queryByText('unsaved')).toBeNull();
  }, 120_000);

  it('is cancelled in one step, however many times Cancel is pressed', async () => {
    const { user } = await edited();
    await go(user, 'Rules');
    await comesBack(user, left() as HTMLElement);
    await user.dblClick(screen.getByRole('button', { name: 'Cancel' }));
    await screen.findByRole('button', { name: /^Key LHI: f/ });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('button', { name: EMPTIED })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  }, 120_000);

  it('is not saved while Cancel reads the layout it is an edit of', async () => {
    const storage = freshStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Qwerty' });
    const { user } = await edited('custom:mine', storage);
    await go(user, 'Rules');
    await comesBack(user, left() as HTMLElement);
    // The storage takes a moment to answer, as a GitHub account does.
    const read = storage.get.bind(storage);
    let answer = () => {};
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    vi.spyOn(storage, 'get').mockImplementation(async (...asked) => {
      await answered;
      return read(...asked);
    });
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    // What is read is about to replace the edits: a save now would be of what Cancel takes back.
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    answer();
    expect(await screen.findByRole('button', { name: /^Key LHI: f/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(screen.queryByText('unsaved')).toBeNull();
  }, 120_000);

  it('is no longer once another is picked over it', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { user } = await edited();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Layout' }), 'Colemak');
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Colemak'),
    );
    expect(confirm).toHaveBeenCalledOnce();
    confirm.mockRestore();
    expect(useDraft.getState().draft).toBeNull();
    await go(user, 'Rules');
    expect(link('Analyze')).toBeInTheDocument();
  }, 60_000);

  it('stays while another layout is only looked at', async () => {
    const { user, push } = await edited();
    await go(user, 'Rules');
    push('/analyze?layout=colemak&corpus=en-general&sample=1000');
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Colemak'),
    );
    await go(user, 'Rules');
    await comesBack(user, left() as HTMLElement);
  }, 60_000);

  it('outlives a reload, in this tab, unless only its memory has it', () => {
    const stored = () => sessionStorage.getItem('layerbench:unsaved-draft') ?? '';
    const { keep, forget } = useDraft.getState();
    const visit = {};
    keep(visit, { layoutRef: 'inline:abc', layer: 1, name: 'Mine' });
    expect(JSON.parse(stored()).state.draft).toEqual({
      layoutRef: 'inline:abc',
      layer: 1,
      name: 'Mine',
    });
    // Another visit has nothing of its own to forget.
    forget({});
    expect(useDraft.getState().draft?.name).toBe('Mine');

    keep(visit, { layoutRef: 'local-draft:1', layer: 0, name: 'Mine' });
    expect(JSON.parse(stored()).state.draft).toBeNull();
    expect(useDraft.getState().draft?.layoutRef).toBe('local-draft:1');
    forget(visit);
    expect(useDraft.getState().draft).toBeNull();
  });

  it('is kept for the visit where the tab stores nothing', () => {
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('the quota is exceeded', 'QuotaExceededError');
    });
    const visit = {};
    expect(() =>
      useDraft.getState().keep(visit, { layoutRef: 'inline:abc', layer: 0, name: 'Mine' }),
    ).not.toThrow();
    refuse.mockRestore();
    expect(useDraft.getState().draft?.name).toBe('Mine');
  });
});

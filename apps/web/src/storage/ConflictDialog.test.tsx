import { bundledLayout, toCanonicalJson } from '@layerbench/core';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDocumentsChanged } from '../state/documents-changed.js';
import { useToasts } from '../state/toasts.js';
import { memoryMarks } from '../test/memory-marks.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { forgetOffered, noteResult, review, startAutoSync, syncNow, useSync } from './auto-sync.js';
import { ConflictDialog } from './ConflictDialog.js';
import { CompositeStorage } from './composite.js';
import type { Conflict } from './syncing.js';
import { StorageProvider } from './use-storage.js';

// Everything of auto-sync is real; only the call that asks for a send is counted.
vi.mock('./auto-sync.js', async (original) => {
  const actual = await original<typeof import('./auto-sync.js')>();
  return { ...actual, syncNow: vi.fn(actual.syncNow) };
});

/** The phone's edit, made offline, and the laptop's, made in the account, of each of `names`. */
async function conflicted(names: string[] = ['Gust']) {
  const marks = memoryMarks();
  const local = new MemoryStorage('local');
  const remote = new MemoryStorage('github');
  const storage = new CompositeStorage(local, remote, marks);
  const offline = new CompositeStorage(local, null, marks);
  for (const name of names) {
    const id = name.toLowerCase();
    await storage.put('layouts', id, { name });
    await offline.put('layouts', id, { name, description: `${name} on the phone` });
    await remote.put('layouts', id, { name, description: `${name} on the laptop` });
  }
  noteResult(await storage.copyUp());
  return { marks, local, remote, storage };
}

function show(storage: CompositeStorage) {
  render(
    <StorageProvider adapter={storage}>
      <ConflictDialog />
    </StorageProvider>,
  );
}

/** A choice, once the dialog lets it be made: it ignores input for a moment after it opens. */
async function choose(
  user: ReturnType<typeof userEvent.setup>,
  name: 'Keep mine' | 'Keep theirs' | 'Delete it',
) {
  const button = await screen.findByRole('button', { name });
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
}

const description = async (store: MemoryStorage, id: string) =>
  (await store.get('layouts', id))?.doc.description;

beforeEach(() => {
  forgetOffered();
  useToasts.setState({ toasts: [] });
});

afterEach(() => {
  useSync.setState({ phase: 'idle', error: null, last: null, reviewing: false, held: null });
});

describe('a dialog that opens by itself', () => {
  it('opens onto the button that overwrites nothing', async () => {
    const { storage } = await conflicted();
    show(storage);
    await screen.findByRole('dialog', { name: 'Two versions of Gust' });
    expect(screen.getByRole('button', { name: 'Decide later' })).toHaveFocus();
  });

  it('does not open over someone typing, and opens once they have left the field', async () => {
    const { storage } = await conflicted();
    act(() => review(false));
    render(
      <>
        <input aria-label="A layout's name" />
        <StorageProvider adapter={storage}>
          <ConflictDialog />
        </StorageProvider>
      </>,
    );
    const field = screen.getByLabelText("A layout's name");
    field.focus();

    act(() => review(true));
    // Typing carries on into the field, not onto a button.
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('dialog', { name: /Two versions/ })).toBeNull();
    expect(field).toHaveFocus();

    act(() => field.blur());
    expect(await screen.findByRole('dialog', { name: 'Two versions of Gust' })).toBeInTheDocument();
  });

  it('puts focus back on the safe button after a choice, for the next one', async () => {
    const user = userEvent.setup();
    const { storage } = await conflicted(['Gust', 'Breeze']);
    show(storage);
    await screen.findByRole('dialog', { name: /Two versions of / });

    await choose(user, 'Keep mine');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Decide later' })).toHaveFocus());
  });
});

describe('a tap meant for something else', () => {
  it('lands on nothing for a moment after the dialog opens by itself', async () => {
    const { storage, remote } = await conflicted();
    show(storage);
    await screen.findByRole('dialog', { name: 'Two versions of Gust' });
    const mine = screen.getByRole('button', { name: 'Keep mine' });
    const theirs = screen.getByRole('button', { name: 'Keep theirs' });
    expect(mine).toBeDisabled();
    expect(theirs).toBeDisabled();
    // The way out is never held up.
    expect(screen.getByRole('button', { name: 'Decide later' })).toBeEnabled();
    expect(await description(remote, 'gust')).toBe('Gust on the laptop');
    await waitFor(() => expect(mine).toBeEnabled());
    expect(theirs).toBeEnabled();
  });
});

describe('choosing between two versions', () => {
  it('shows both versions, when each was saved, and what differs', async () => {
    const { storage } = await conflicted();
    show(storage);
    const dialog = await screen.findByRole('dialog', { name: 'Two versions of Gust' });

    expect(dialog).toHaveTextContent('One layout to choose');
    expect(within(dialog).getByText('This browser')).toBeInTheDocument();
    expect(within(dialog).getByText('Your GitHub account')).toBeInTheDocument();
    expect(dialog.textContent).toMatch(/Saved .*\d/);
    expect(dialog).toHaveTextContent(
      'description: “Gust on the phone” in this browser, “Gust on the laptop” in GitHub',
    );
    expect(dialog).toHaveTextContent('nothing is replaced until you do');
  });

  it('links to a comparison of two layouts that read as layouts', async () => {
    const qwerty = toCanonicalJson(bundledLayout('qwerty') as never);
    const marks = memoryMarks();
    const local = new MemoryStorage('local');
    const remote = new MemoryStorage('github');
    const storage = new CompositeStorage(local, remote, marks);
    await storage.put('layouts', 'qwerty-mine', qwerty);
    await new CompositeStorage(local, null, marks).put('layouts', 'qwerty-mine', {
      ...qwerty,
      description: 'phone',
    });
    await remote.put('layouts', 'qwerty-mine', { ...qwerty, description: 'laptop' });
    noteResult(await storage.copyUp());
    show(storage);

    const link = await screen.findByRole('link', { name: /Compare them side by side/ });
    expect(link).toHaveAttribute('href', expect.stringMatching(/\/compare#layout=inline%3A/));
    expect(link).toHaveAttribute('target', '_blank');
  });

  it("keeps this browser's version: it goes to the account, and the dialog is done", async () => {
    const user = userEvent.setup();
    const { storage, local, remote, marks } = await conflicted();
    show(storage);
    await screen.findByRole('dialog', { name: 'Two versions of Gust' });

    await choose(user, 'Keep mine');

    await waitFor(async () => expect(await description(remote, 'gust')).toBe('Gust on the phone'));
    expect(await description(local, 'gust')).toBe('Gust on the phone');
    expect(marks.count()).toBe(0);
    expect(useToasts.getState().toasts.map((t) => t.text)).toContain(
      "Kept this browser's version of Gust",
    );
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Two versions/ })).toBeNull());
    expect(useSync.getState().last?.conflicts).toEqual([]);
  });

  it("keeps the account's version: this browser's copy becomes it, and the account's is not touched", async () => {
    const user = userEvent.setup();
    const { storage, local, remote, marks } = await conflicted();
    show(storage);
    await screen.findByRole('dialog', { name: 'Two versions of Gust' });

    await choose(user, 'Keep theirs');

    await waitFor(async () => expect(await description(local, 'gust')).toBe('Gust on the laptop'));
    expect(await description(remote, 'gust')).toBe('Gust on the laptop');
    expect(marks.count()).toBe(0);
    expect(useToasts.getState().toasts.map((t) => t.text)).toContain(
      "Kept GitHub's version of Gust",
    );
    // Whatever has the layout open is told its copy was replaced.
    expect(useDocumentsChanged.getState().changed).toContain('layouts/gust');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Two versions/ })).toBeNull());
  });

  it('can be put off: both versions stay as they are, and the conflict is still there to choose', async () => {
    const user = userEvent.setup();
    const { storage, local, remote, marks } = await conflicted();
    show(storage);
    await screen.findByRole('dialog', { name: 'Two versions of Gust' });

    await user.click(screen.getByRole('button', { name: 'Decide later' }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Two versions/ })).toBeNull());
    expect(await description(local, 'gust')).toBe('Gust on the phone');
    expect(await description(remote, 'gust')).toBe('Gust on the laptop');
    expect(marks.has('layouts', 'gust')).toBe(true);
    expect(useSync.getState()).toMatchObject({ reviewing: false });
    expect(useSync.getState().last?.conflicts).toHaveLength(1);

    // Open to the user again whenever they ask, from the status.
    act(() => review(true));
    expect(await screen.findByRole('dialog', { name: 'Two versions of Gust' })).toBeInTheDocument();
  });

  it('is put off by closing it any other way too, as Escape does', async () => {
    const { storage, remote } = await conflicted();
    show(storage);
    const dialog = await screen.findByRole('dialog', { name: 'Two versions of Gust' });

    fireEvent(dialog, new Event('close'));

    await waitFor(() => expect(useSync.getState().reviewing).toBe(false));
    expect(await description(remote, 'gust')).toBe('Gust on the laptop');
  });

  it('asks about each of several in turn, in one dialog', async () => {
    const user = userEvent.setup();
    const { storage, local, remote } = await conflicted(['Gust', 'Breeze']);
    show(storage);
    const dialog = await screen.findByRole('dialog', { name: /Two versions of / });
    expect(dialog).toHaveTextContent('Layout 1 of 2 to choose');
    const first = (dialog.querySelector('h2')?.textContent ?? '').replace('Two versions of ', '');

    await choose(user, 'Keep mine');
    const next = await screen.findByRole('dialog', {
      name: (name) => name.startsWith('Two versions of ') && !name.endsWith(first),
    });
    expect(next).toHaveTextContent('One layout to choose');

    await choose(user, 'Keep theirs');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Two versions/ })).toBeNull());

    // One of each, as the user chose, and nothing else touched.
    const sent = [await description(remote, 'gust'), await description(remote, 'breeze')];
    expect(sent.filter((d) => String(d).endsWith('on the phone'))).toHaveLength(1);
    expect(sent.filter((d) => String(d).endsWith('on the laptop'))).toHaveLength(1);
    expect(await description(local, 'gust')).toBe(await description(remote, 'gust'));
    expect(await description(local, 'breeze')).toBe(await description(remote, 'breeze'));
  });

  it('writes nothing when the account changed again since it was shown, and says so', async () => {
    const user = userEvent.setup();
    const { storage, local, remote, marks } = await conflicted();
    // As in the app, where a pass is running for as long as someone is signed in.
    const stop = startAutoSync(storage, marks);
    show(storage);
    await screen.findByRole('dialog', { name: 'Two versions of Gust' });
    await remote.put('layouts', 'gust', { name: 'Gust', description: 'Gust on the laptop, again' });

    await choose(user, 'Keep mine');

    await waitFor(() =>
      expect(useToasts.getState().toasts.map((t) => t.text)).toContain(
        'Gust changed again in your GitHub account, so nothing was replaced. Choose again.',
      ),
    );
    expect(await description(remote, 'gust')).toBe('Gust on the laptop, again');
    expect(await description(local, 'gust')).toBe('Gust on the phone');
    expect(marks.has('layouts', 'gust')).toBe(true);
    // It is asked about afresh, against what the account holds now.
    await waitFor(() =>
      expect(screen.getByRole('dialog', { name: 'Two versions of Gust' })).toHaveTextContent(
        'Gust on the laptop, again',
      ),
    );
    stop();
  });

  it('says it was this browser that changed, not the account, when Keep mine finds it edited since', async () => {
    const user = userEvent.setup();
    const { storage, remote } = await conflicted();
    show(storage);
    await screen.findByRole('dialog', { name: 'Two versions of Gust' });
    await storage.put('layouts', 'gust', { name: 'Gust', description: 'edited since' });
    vi.mocked(syncNow).mockClear();

    await choose(user, 'Keep mine');
    await waitFor(() =>
      expect(useToasts.getState().toasts.map((t) => t.text)).toContain(
        'Gust was edited in this browser since you were shown it, so nothing was replaced. Choose again.',
      ),
    );
    expect(await description(remote, 'gust')).toBe('Gust on the laptop');
    // Asked about afresh as it now is, not left to the next attempt.
    expect(syncNow).toHaveBeenCalled();
  });

  it("writes nothing, and says it was this browser's copy that changed, when it was edited since", async () => {
    const user = userEvent.setup();
    const { storage, local, remote } = await conflicted();
    show(storage);
    await screen.findByRole('dialog', { name: 'Two versions of Gust' });
    // Edited here while the dialog was showing the two.
    await storage.put('layouts', 'gust', { name: 'Gust', description: 'edited since' });

    await choose(user, 'Keep theirs');
    await waitFor(() =>
      expect(useToasts.getState().toasts.map((t) => t.text)).toContain(
        'Gust was edited in this browser since you were shown it, so nothing was replaced. Choose again.',
      ),
    );
    expect(await description(local, 'gust')).toBe('edited since');
    expect(await description(remote, 'gust')).toBe('Gust on the laptop');
  });

  it("keeps this browser's version, and asks whether to keep it, when the account's was deleted since", async () => {
    const user = userEvent.setup();
    const { storage, local, remote, marks } = await conflicted();
    const stop = startAutoSync(storage, marks);
    show(storage);
    await screen.findByRole('dialog', { name: 'Two versions of Gust' });
    await remote.delete('layouts', 'gust');

    await choose(user, 'Keep theirs');

    await waitFor(() =>
      expect(useToasts.getState().toasts.map((t) => t.text)).toContain(
        'Gust was deleted from your GitHub account since you were shown it, so nothing was replaced.',
      ),
    );
    expect(await description(local, 'gust')).toBe('Gust on the phone');
    // Not sent back unasked: asked about, as a layout the account deleted.
    await screen.findByRole('dialog', { name: 'Gust was deleted from your GitHub account' });
    expect(await remote.get('layouts', 'gust')).toBeNull();
    stop();
  });

  it('says why a choice could not be kept, and writes nothing', async () => {
    const user = userEvent.setup();
    const { storage, remote } = await conflicted();
    show(storage);
    await screen.findByRole('dialog', { name: 'Two versions of Gust' });
    const put = remote.put.bind(remote);
    remote.put = async () => {
      throw new Error('GitHub responded 503');
    };

    await choose(user, 'Keep mine');
    await waitFor(() =>
      expect(useToasts.getState().toasts.map((t) => t.text)).toContain(
        "Could not keep this browser's version of Gust: GitHub responded 503",
      ),
    );
    remote.put = put;
    expect(await description(remote, 'gust')).toBe('Gust on the laptop');
    expect(screen.getByRole('dialog', { name: 'Two versions of Gust' })).toBeInTheDocument();
  });

  it('settles nothing over a store that does not sync, and stays to be chosen', async () => {
    const user = userEvent.setup();
    const storage = new MemoryStorage('local');
    const mine = { name: 'Gust', description: 'Gust on the phone' };
    await storage.put('layouts', 'gust', mine);
    const conflict: Conflict = {
      collection: 'layouts',
      id: 'gust',
      name: 'Gust',
      mine: { doc: mine, updatedAt: '2026-12-01T10:00:00.000Z' },
      theirs: {
        name: 'Gust',
        doc: { name: 'Gust', description: 'Gust on the laptop' },
        updatedAt: '2026-12-01T11:00:00.000Z',
        sha: 'laptop',
      },
    };
    noteResult({ copied: 0, current: 0, conflicts: [conflict], taken: 0, failed: [], removed: [] });
    vi.mocked(syncNow).mockClear();
    render(
      <StorageProvider adapter={storage}>
        <ConflictDialog />
      </StorageProvider>,
    );
    await screen.findByRole('dialog', { name: 'Two versions of Gust' });

    await choose(user, 'Keep mine');
    expect(screen.getByRole('dialog', { name: 'Two versions of Gust' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keep mine' })).toBeEnabled();
    expect(useToasts.getState().toasts).toEqual([]);
    expect(syncNow).not.toHaveBeenCalled();
    expect(useSync.getState().last?.conflicts).toEqual([conflict]);
    expect(await description(storage, 'gust')).toBe('Gust on the phone');
  });

  it('is not there while there is nothing to choose', () => {
    render(
      <StorageProvider adapter={new CompositeStorage(new MemoryStorage('l'), null)}>
        <ConflictDialog />
      </StorageProvider>,
    );
    act(() => review(true));
    expect(screen.queryByRole('dialog', { name: /Two versions/ })).toBeNull();
  });
});

describe('choosing whether to keep a layout the account deleted', () => {
  /** The phone's edit, made offline, of a layout the laptop then deleted from the account. */
  async function deletedThere() {
    const marks = memoryMarks();
    const local = new MemoryStorage('local');
    const remote = new MemoryStorage('github');
    const storage = new CompositeStorage(local, remote, marks);
    await storage.put('layouts', 'gust', { name: 'Gust' });
    await new CompositeStorage(local, null, marks).put('layouts', 'gust', {
      name: 'Gust',
      description: 'Gust on the phone',
    });
    await remote.delete('layouts', 'gust');
    noteResult(await storage.copyUp());
    return { marks, local, remote, storage };
  }

  it('says it was deleted from the account, when, and offers to keep it or delete it', async () => {
    const { storage } = await deletedThere();
    show(storage);
    const dialog = await screen.findByRole('dialog', {
      name: 'Gust was deleted from your GitHub account',
    });
    expect(
      within(dialog).getByText(
        /was deleted from your GitHub account, and this browser still has it/,
      ),
    ).toBeVisible();
    expect(within(dialog).getByText(/^Deleted /)).toBeVisible();
    expect(within(dialog).queryByText('What differs')).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Keep mine' })).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Delete it' })).toBeVisible();
  });

  it('sends it back to the account with Keep mine', async () => {
    const user = userEvent.setup();
    const { storage, remote, marks } = await deletedThere();
    show(storage);
    await screen.findByRole('dialog', { name: 'Gust was deleted from your GitHub account' });
    await choose(user, 'Keep mine');
    await waitFor(async () => expect(await description(remote, 'gust')).toBe('Gust on the phone'));
    expect(marks.has('layouts', 'gust')).toBe(false);
    expect(useSync.getState().last?.conflicts).toEqual([]);
  });

  it('deletes it from this browser too with Delete it, and leaves the account as it is', async () => {
    const user = userEvent.setup();
    const { storage, local, remote, marks } = await deletedThere();
    show(storage);
    await screen.findByRole('dialog', { name: 'Gust was deleted from your GitHub account' });
    await choose(user, 'Delete it');
    await waitFor(() =>
      expect(useToasts.getState().toasts.map((t) => t.text)).toContain(
        'Deleted Gust from this browser',
      ),
    );
    expect(await local.get('layouts', 'gust')).toBeNull();
    expect(await remote.get('layouts', 'gust')).toBeNull();
    expect(marks.has('layouts', 'gust')).toBe(false);
    expect(marks.base('layouts', 'gust')).toBeNull();
    expect(useSync.getState().last?.conflicts).toEqual([]);
  });

  it('deletes nothing when the account has it again since it was shown, and says so', async () => {
    const user = userEvent.setup();
    const { storage, local, remote } = await deletedThere();
    show(storage);
    await screen.findByRole('dialog', { name: 'Gust was deleted from your GitHub account' });
    await remote.put('layouts', 'gust', { name: 'Gust', description: 'Gust made again' });
    await choose(user, 'Delete it');
    await waitFor(() =>
      expect(useToasts.getState().toasts.map((t) => t.text)).toContain(
        'Gust was saved again in your GitHub account, so nothing was replaced. Choose again.',
      ),
    );
    expect(await description(local, 'gust')).toBe('Gust on the phone');
  });
});

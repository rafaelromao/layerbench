import type { StorageAdapter } from '@layerbench/core';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { useGitHubSession } from '../auth/github-session.js';
import { recordProposal } from '../proposals/proposals.js';
import { useToasts } from '../state/toasts.js';
import { bar, freshStorage, key, linkOf, PULL, proposing, seed } from '../test/analyze-editing.js';
import { keyNamed } from '../test/keys.js';
import { renderRoute } from '../test/render.js';

/**
 * The order of what Save, Propose change and Save as copy do, as one log: the writes to the custom
 * layouts and their proposals, the changes proposed to the sign-in server, and the toasts. Pinned
 * before their rules were taken out of `Workbench.tsx`, and kept unchanged since: a toast told
 * before the network is answered, or an editor marked saved before a proposal is kept, is what a
 * user sees, and an `await` added or lost moves it.
 *
 * Not logged, as other parts of the page do them on their own schedule: reads, GitHub's answers
 * about a pull request (the tag asks on its own), and the address (the layout opened in place
 * writes it from its own effects). Each case starts its log once the page has settled, and waits
 * for its last event before reading the whole of it. That the editor is marked saved before a
 * proposal is sent is seen instead by holding the proposal unanswered: the layout is no longer
 * marked unsaved meanwhile.
 */
function watched(storage: StorageAdapter): {
  storage: StorageAdapter;
  log: string[];
  stop: () => void;
} {
  const log: string[] = [];
  const logged = (collection: string) => collection === 'layouts' || collection === 'proposals';
  const proxy = new Proxy(storage, {
    get(target, prop) {
      const member = Reflect.get(target, prop);
      if (typeof member !== 'function') return member;
      if (prop === 'put' || prop === 'delete') {
        return (collection: string, id: string, ...rest: unknown[]) => {
          if (logged(collection)) log.push(`${String(prop)} ${collection}/${id}`);
          return (member as (...args: unknown[]) => unknown).call(target, collection, id, ...rest);
        };
      }
      return member.bind(target);
    },
  });
  const unsubscribe = useToasts.subscribe((s, prev) => {
    for (const t of s.toasts)
      if (!prev.toasts.some((p) => p.id === t.id)) log.push(`${t.kind}: ${t.text}`);
  });
  return { storage: proxy, log, stop: unsubscribe };
}

/**
 * The sign-in server's propose route, each change sent to it logged as it is asked, and answered
 * once `answered` is: an unanswered change shows what the page did before it sent it.
 */
function logProposals(log: string[], answered: Promise<void> = Promise.resolve()): void {
  const stubbed = globalThis.fetch;
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith('/api/auth/propose')) {
      log.push('propose');
      await answered;
    }
    return stubbed(input, init);
  });
}

/** A promise kept until `answer` is called. */
function held(): { answered: Promise<void>; answer: () => void } {
  let answer = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  return { answered, answer };
}

const start = (log: string[]) => log.splice(0, log.length);

const signedOut = () =>
  useGitHubSession.setState({ status: 'unknown', login: null, maintainer: false });

describe('the order of what Save, Propose change and Save as copy do', () => {
  it('saves a layout with an open proposal, tells so, then sends the proposal this version', async () => {
    const user = userEvent.setup();
    const seeded = freshStorage();
    await seed(seeded, 'qwerty', 'plain', { name: 'Plain' });
    await recordProposal(seeded, 'plain', {
      name: 'Plain',
      target: { kind: 'bundled', id: 'qwerty' },
      url: PULL,
    });
    const { storage, log, stop } = watched(seeded);
    await proposing();
    logProposals(log);
    try {
      renderRoute('/analyze?layout=custom%3Aplain&corpus=en-general&sample=1000', { storage });
      await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
      await within(bar()).findByRole('link', { name: 'proposed' });
      key('Key LHM: d').focus();
      await user.keyboard('ç{Enter}');
      await screen.findByRole('button', { name: keyNamed('Key LHM: ç') });
      start(log);

      await user.click(within(bar()).getByRole('button', { name: 'Save' }));
      await waitFor(() =>
        expect(log).toContain('info: Your proposed change to Plain has this version'),
      );
      expect(log).toEqual([
        'put layouts/plain',
        'info: Saved Plain',
        'propose',
        'info: Your proposed change to Plain has this version',
      ]);
    } finally {
      stop();
      vi.unstubAllGlobals();
      signedOut();
    }
  }, 60_000);

  it('saves a renamed layout, forgets a proposal kept under its new id, and moves its own there', async () => {
    const user = userEvent.setup();
    const seeded = freshStorage();
    await seed(seeded, 'qwerty', 'plain', { name: 'Plain' });
    await recordProposal(seeded, 'plain', {
      name: 'Plain',
      target: { kind: 'bundled', id: 'qwerty' },
      url: PULL,
    });
    // Left under the id the new name gives, by a copy since deleted: not this layout's.
    await recordProposal(seeded, 'breeze', {
      name: 'Breeze',
      target: { kind: 'bundled', id: 'colemak' },
      url: null,
    });
    const { storage, log, stop } = watched(seeded);
    await proposing();
    const { answered, answer } = held();
    logProposals(log, answered);
    try {
      renderRoute('/analyze?layout=custom%3Aplain&corpus=en-general&sample=1000', { storage });
      await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
      await within(bar()).findByRole('link', { name: 'proposed' });
      const name = within(bar()).getByLabelText('Name');
      await user.clear(name);
      await user.type(name, 'Breeze');
      await waitFor(() => expect(within(bar()).getByLabelText('Name')).toHaveValue('Breeze'));
      await user.keyboard('{Enter}');
      await within(bar()).findByText('unsaved');
      start(log);

      await user.click(within(bar()).getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(log).toContain('propose'));
      // The proposal not yet answered, the editor is already marked saved under the new name.
      await waitFor(() => expect(within(bar()).queryByText('unsaved')).toBeNull());
      answer();
      await waitFor(() =>
        expect(log).toContain('info: Your proposed change to Plain has this version'),
      );
      expect(log).toEqual([
        'put layouts/breeze',
        'delete layouts/plain',
        'info: Saved Breeze',
        'delete proposals/breeze',
        'propose',
        'put proposals/breeze',
        'delete proposals/plain',
        'info: Your proposed change to Plain has this version',
      ]);
    } finally {
      answer();
      stop();
      vi.unstubAllGlobals();
      signedOut();
    }
  }, 60_000);

  it('proposes a change: saves the copy, keeps the proposal, sends it, keeps its pull request', async () => {
    const user = userEvent.setup();
    const { storage, log, stop } = watched(freshStorage());
    await proposing();
    const { answered, answer } = held();
    logProposals(log, answered);
    try {
      renderRoute('/analyze?layout=colemak&corpus=en-general&sample=1000', { storage });
      await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
      key('Key LHM: s').focus();
      await user.keyboard('ç{Enter}');
      await screen.findByRole('button', { name: keyNamed('Key LHM: ç') });
      expect(within(bar()).getByText('unsaved')).toBeInTheDocument();
      start(log);

      await user.click(within(bar()).getByRole('button', { name: 'Save' }));
      const choice = await screen.findByRole('dialog', { name: 'Save Colemak' });
      await user.click(within(choice).getByRole('button', { name: 'Propose change' }));
      await waitFor(() => expect(log).toContain('propose'));
      // The change not yet answered, the editor is already marked saved as the copy.
      await waitFor(() => expect(within(bar()).queryByText('unsaved')).toBeNull());
      answer();
      await within(choice).findByRole('link', { name: PULL });
      expect(log).toEqual([
        'put layouts/colemak',
        'put proposals/colemak',
        'propose',
        'put proposals/colemak',
      ]);
    } finally {
      answer();
      stop();
      vi.unstubAllGlobals();
      signedOut();
    }
  }, 60_000);

  it('proposes a change the server refuses: the copy stays, its proposal goes', async () => {
    const user = userEvent.setup();
    const { storage, log, stop } = watched(freshStorage());
    await proposing(0, 'the layout does not compile');
    logProposals(log);
    try {
      renderRoute('/analyze?layout=colemak&corpus=en-general&sample=1000', { storage });
      await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
      start(log);

      await user.click(within(bar()).getByRole('button', { name: 'Save' }));
      const choice = await screen.findByRole('dialog', { name: 'Save Colemak' });
      await user.click(within(choice).getByRole('button', { name: 'Propose change' }));
      expect(await within(choice).findByRole('alert')).toHaveTextContent(
        'Nothing was proposed: the layout does not compile. Your copy is saved among your layouts.',
      );
      expect(log).toEqual([
        'put layouts/colemak',
        'put proposals/colemak',
        'propose',
        'delete proposals/colemak',
      ]);
    } finally {
      stop();
      vi.unstubAllGlobals();
      signedOut();
    }
  }, 60_000);

  it('saves a copy, tells so once it is stored, and opens it', async () => {
    const user = userEvent.setup();
    const { storage, log, stop } = watched(freshStorage());
    try {
      const { currentSearch } = renderRoute(
        '/analyze?layout=qwerty&corpus=en-general&sample=1000',
        {
          storage,
        },
      );
      await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
      start(log);

      await user.click(within(bar()).getByRole('button', { name: 'Save as copy' }));
      const dialog = screen.getByRole('dialog', { name: 'Save Qwerty as a copy' });
      await user.click(within(dialog).getByRole('button', { name: 'Save copy' }));
      await waitFor(() => expect(log).toContain('info: Saved Qwerty copy'));
      expect(log).toEqual(['put layouts/qwerty-copy', 'info: Saved Qwerty copy']);
      await linkOf(currentSearch, 'qwerty-copy');
    } finally {
      stop();
    }
  }, 60_000);
});

import { bundledLayout, type Layout, toCanonicalJson } from '@layerbench/core';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initGitHubSession, useGitHubSession } from '../auth/github-session.js';
import { bar, carried } from '../test/analyze-editing.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { RecordingClient } from '../test/recording-client.js';
import { renderRoute } from '../test/render.js';
import { seedVariant } from '../test/variants.js';

/**
 * What leaves this browser: nothing sent of a layout says that it has variants, and nothing sent of
 * a variant says which layout it is of. An image's link is the one Share gives.
 */

const PULL = 'https://github.com/rafaelromao/layerbench/pull/100';

/** What the sign-in server is sent, signed in as `you`: each layout submitted or change proposed. */
async function serving(): Promise<unknown[]> {
  const sent: unknown[] = [];
  localStorage.setItem('layerbench:github-session', 'sealed');
  const reply = (body: unknown) =>
    new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (/\/api\/auth\/(submit|propose)$/.test(url)) {
      sent.push(JSON.parse(String(init?.body)));
      return reply({ url: PULL });
    }
    if (!url.includes('/api/auth/')) throw new Error(`nothing at ${url}`);
    return reply({
      available: true,
      clientId: 'Iv1.client',
      signedIn: true,
      login: 'you',
      token: 'ghu_one',
      expiresAt: Date.now() + 3600_000,
    });
  });
  await initGitHubSession();
  return sent;
}

afterEach(() => {
  vi.unstubAllGlobals();
  useGitHubSession.setState({ status: 'unknown', login: null });
});

/** Analyze open on `ref`, with nothing analyzed: only what is sent is looked at. */
async function analyze(ref: string, storage: MemoryStorage) {
  const route = renderRoute(`/analyze?layout=${encodeURIComponent(ref)}`, {
    client: new RecordingClient(),
    storage,
  });
  await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
  return { ...route, user: userEvent.setup() };
}

/** The regular link Share offers for the layout open. */
async function regularLink(user: ReturnType<typeof userEvent.setup>): Promise<URL> {
  await user.click(screen.getByRole('button', { name: 'Share link' }));
  const field = await screen.findByLabelText('Regular link');
  const link = new URL((field as HTMLInputElement).value);
  await user.keyboard('{Escape}');
  return link;
}

/** The layout a share link holds, read back. */
const heldBy = (link: URL) => carried(`?${link.hash.slice(1)}`);

const mine: Layout = {
  ...(bundledLayout('qwerty') as Layout),
  id: 'mine',
  name: 'Mine',
  author: 'Ana',
  description: 'Mine.',
};

describe('What is sent of a layout', () => {
  /** Everything a layout is sent as from Analyze, the layout stored in `storage`. */
  async function sentOf(storage: MemoryStorage) {
    const sent = await serving();
    await storage.put('layouts', 'mine', toCanonicalJson(mine));
    const { user, currentAddress, unmount } = await analyze('custom:mine', storage);
    const link = await regularLink(user);
    await user.click(screen.getByRole('tab', { name: 'Export' }));
    const exported = (screen.getByLabelText('Layout JSON') as HTMLTextAreaElement).value;
    await user.click(within(bar()).getByRole('button', { name: 'Submit' }));
    await user.click(await screen.findByRole('button', { name: 'Open the pull request' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    const address = currentAddress();
    unmount();

    // A change to a bundled layout, proposed: one that names its author, as Qwerty does not.
    const change = await analyze('colemak', storage);
    await user.click(within(bar()).getByRole('button', { name: 'Save' }));
    await user.click(await screen.findByRole('button', { name: 'Propose change' }));
    await waitFor(() => expect(sent).toHaveLength(2));
    change.unmount();
    return { address, link: link.href, exported, sent };
  }

  it('is the same whether or not it has variants', async () => {
    const alone = await sentOf(new MemoryStorage());
    const storage = new MemoryStorage();
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Secret', description: 'Secret' });
    await seedVariant(storage, 'w', { base: 'colemak', name: 'Secret too' });
    expect(await sentOf(storage)).toEqual(alone);
    expect(alone.sent).toHaveLength(2);
  }, 120_000);
});

describe('What is sent of a variant', () => {
  it('holds it whole and says nothing of the layout it is of, or of the others', async () => {
    await serving();
    const storage = new MemoryStorage();
    await storage.put('layouts', 'mine', toCanonicalJson(mine));
    const own = { author: 'Ana', description: 'Wide.', from: 'colemak' } as const;
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Wide', ...own });
    await seedVariant(storage, 'w', { base: 'custom:mine', name: 'Secret', ...own });
    const { user } = await analyze('variant:v', storage);
    const link = await regularLink(user);

    expect([...link.searchParams.keys()]).toEqual(['share']);
    const held = await heldBy(link);
    expect(held).toMatchObject({ id: 'variant:v', name: 'Wide' });
    const whole = await storage.get('variants', 'v');
    expect(toCanonicalJson(held as Layout)).toEqual(whole?.doc.layout);
    expect(JSON.stringify(held)).not.toMatch(/mine|secret|"base":"custom/i);
    // It has no public page: there is no public link to give.
    expect(screen.queryByLabelText('Public link')).toBeNull();
  }, 60_000);

  it('is a layout of their own to whoever opens it', async () => {
    await serving();
    const storage = new MemoryStorage();
    await seedVariant(storage, 'v', { base: 'qwerty', name: 'Wide' });
    const from = await analyze('variant:v', storage);
    const link = await regularLink(from.user);
    from.unmount();

    const theirs = new MemoryStorage();
    renderRoute(`${link.pathname}${link.search}${link.hash}`, {
      client: new RecordingClient(),
      storage: theirs,
      browser: true,
    });
    await waitFor(() => expect(within(bar()).getByLabelText('Name')).toHaveValue('Wide'));
    // Saved, it is a custom layout like any other a link brings: Save asks what to call the copy.
    expect(within(bar()).queryByRole('button', { name: 'Promote' })).toBeNull();
    const user = userEvent.setup();
    await user.click(within(bar()).getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save a copy' });
    await user.click(within(dialog).getByRole('button', { name: 'Save copy' }));
    await waitFor(async () => expect(await theirs.list('layouts')).toHaveLength(1));
    const saved = (await theirs.list('layouts'))[0];
    expect((await theirs.get('layouts', saved.id))?.doc.id).toBe(saved.id);
    expect(await theirs.list('variants')).toEqual([]);
  }, 60_000);
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { IndexedDbAdapter } from '../storage/indexeddb.js';
import { seedVariant, variantsIn } from '../test/variants.js';
import {
  followProposal,
  forgetProposal,
  type Proposal,
  proposalOf,
  pullApi,
  readProposal,
  readPullState,
  recordProposal,
  settleProposals,
} from './proposals.js';

let n = 0;
const freshStorage = () => new IndexedDbAdapter(`proposals-${++n}`);

const COLEMAK = {
  name: 'Colemak',
  target: { kind: 'bundled', id: 'colemak' },
  url: 'https://github.com/rafaelromao/layerbench/pull/100',
} satisfies Proposal;

describe('a proposed change, as the browser keeps it', () => {
  it('reads back what was recorded, under the custom layout that holds it', async () => {
    const storage = freshStorage();
    await recordProposal(storage, 'colemak', COLEMAK);
    const stored = await storage.get('proposals', 'colemak');
    expect(readProposal(stored?.doc)).toEqual(COLEMAK);
  });

  it('reads nothing that is not a proposal on github.com', () => {
    expect(readProposal({ ...COLEMAK, url: 'https://example.com/pull/1' })).toBeNull();
    expect(readProposal({ ...COLEMAK, target: { kind: 'custom', id: 'colemak' } })).toBeNull();
    expect(readProposal({ name: 'Colemak' })).toBeNull();
    // One saved but not sent yet has no pull request.
    expect(readProposal({ ...COLEMAK, url: null })).toEqual({ ...COLEMAK, url: null });
  });

  it("finds its pull request's address in GitHub's API", () => {
    expect(pullApi(COLEMAK.url)).toBe(
      'https://api.github.com/repos/rafaelromao/layerbench/pulls/100',
    );
    expect(pullApi('https://github.com/someone/else/pull/1')).toBeNull();
  });

  it('takes nothing else for the address of one of its pull requests', () => {
    const pulls = 'https://github.com/rafaelromao/layerbench/pull/';
    for (const url of [
      pulls,
      `${pulls}12/files`,
      `${pulls}12#discussion`,
      `${pulls}12\n`,
      `${pulls}one`,
      ` ${pulls}12`,
      'http://github.com/rafaelromao/layerbench/pull/12',
      'https://githubxcom/rafaelromao/layerbench/pull/12',
      'https://github.com/rafaelromao/layerbench/issues/12',
    ]) {
      expect(pullApi(url), url).toBeNull();
      expect(readProposal({ ...COLEMAK, url }), url).toBeNull();
    }
  });
});

describe('settling the proposals whose pull requests are done', () => {
  async function withTwo() {
    const storage = freshStorage();
    for (const id of ['colemak', 'breeze']) {
      await storage.put('layouts', id, { format: 'layerbench/layout@1', name: id });
    }
    await recordProposal(storage, 'colemak', COLEMAK);
    await recordProposal(storage, 'breeze', {
      name: 'Breeze',
      target: { kind: 'community', id: 'breeze' },
      url: 'https://github.com/rafaelromao/layerbench/pull/101',
    });
    return storage;
  }

  it('removes a merged one with its copy, and leaves a closed one an ordinary custom layout', async () => {
    const storage = await withTwo();
    const outcome = await settleProposals(storage, async (url) =>
      url.endsWith('/100') ? 'merged' : 'closed',
    );
    expect(outcome).toEqual({ accepted: ['Colemak'], declined: ['Breeze'], landing: [] });
    expect((await storage.list('layouts')).map((e) => e.id)).toEqual(['breeze']);
    expect(await storage.list('proposals')).toEqual([]);
  });

  it('moves the variants of a merged one’s copy to the layout it was proposed to, before the copy goes', async () => {
    const storage = await withTwo();
    await seedVariant(storage, 'v', { base: 'custom:colemak', name: 'Looser' });
    await seedVariant(storage, 'w', { base: 'custom:breeze', name: 'Tighter' });
    await seedVariant(storage, 'x', { base: 'custom:other', name: 'Of another' });
    expect(await settleProposals(storage, async () => 'merged')).toMatchObject({
      accepted: ['Breeze', 'Colemak'],
    });
    expect(await storage.list('layouts')).toEqual([]);
    expect(await variantsIn(storage)).toEqual([
      { name: 'Looser', base: 'colemak' },
      { name: 'Of another', base: 'custom:other' },
      { name: 'Tighter', base: 'community:breeze' },
    ]);
  });

  it('keeps a merged one, copy and all, while a variant of the copy cannot be moved', async () => {
    const storage = await withTwo();
    await seedVariant(storage, 'v', { base: 'custom:colemak', name: 'Looser' });
    const put = vi.spyOn(storage, 'put').mockRejectedValue(new Error('no room'));
    const merged = async (url: string) => (url.endsWith('/100') ? 'merged' : 'open');
    expect(await settleProposals(storage, merged)).toEqual({
      accepted: [],
      declined: [],
      landing: ['colemak'],
    });
    expect((await storage.list('layouts')).map((e) => e.id).sort()).toEqual(['breeze', 'colemak']);
    expect(await variantsIn(storage)).toEqual([{ name: 'Looser', base: 'custom:colemak' }]);

    // The next visit moves it, and the copy goes then.
    put.mockRestore();
    expect(await settleProposals(storage, merged)).toMatchObject({ accepted: ['Colemak'] });
    expect(await variantsIn(storage)).toEqual([{ name: 'Looser', base: 'colemak' }]);
  });

  it('leaves the variants of a declined one’s copy with it', async () => {
    const storage = await withTwo();
    await seedVariant(storage, 'v', { base: 'custom:colemak', name: 'Looser' });
    await settleProposals(storage, async () => 'closed');
    expect(await variantsIn(storage)).toEqual([{ name: 'Looser', base: 'custom:colemak' }]);
  });

  it('asks about each pull request with the kind of layout it changes', async () => {
    const storage = await withTwo();
    const asked: string[] = [];
    await settleProposals(storage, async (url, kind) => {
      asked.push(`${url.split('/').pop()} ${kind}`);
      return 'open';
    });
    expect(asked.sort()).toEqual(['100 bundled', '101 community']);
  });

  it('forgets one whose copy was deleted, sent or not, and leaves one not sent yet', async () => {
    const storage = await withTwo();
    await storage.delete('layouts', 'colemak');
    await recordProposal(storage, 'gone', { ...COLEMAK, url: null });
    await recordProposal(storage, 'breeze', { ...COLEMAK, name: 'Breeze', url: null });
    const read: string[] = [];
    const outcome = await settleProposals(storage, async (url) => {
      read.push(url);
      return 'merged';
    });
    expect(outcome).toEqual({ accepted: [], declined: [], landing: [] });
    expect(read).toEqual([]);
    expect((await storage.list('proposals')).map((e) => e.id)).toEqual(['breeze']);
    expect(await forgetProposal(storage, 'breeze')).toBe(true);
    expect(await forgetProposal(storage, 'breeze')).toBe(false);
  });

  it('leaves one whose pull request is open, or cannot be read, as it is', async () => {
    const storage = await withTwo();
    const outcome = await settleProposals(storage, async (url) =>
      url.endsWith('/100') ? 'open' : 'unknown',
    );
    expect(outcome).toEqual({ accepted: [], declined: [], landing: [] });
    expect(await storage.list('proposals')).toHaveLength(2);
  });

  it('keeps a merged one, copy and all, while the app open has not got its change yet', async () => {
    // The Library's layouts are the app's own, so the change reaches them with the next deploy, a
    // quarter of an hour after the merge: until then the copy is all the owner has of it.
    const storage = await withTwo();
    const outcome = await settleProposals(storage, async (url) =>
      url.endsWith('/100') ? 'landing' : 'closed',
    );
    expect(outcome).toEqual({ accepted: [], declined: ['Breeze'], landing: ['colemak'] });
    expect((await storage.list('layouts')).map((e) => e.id).sort()).toEqual(['breeze', 'colemak']);
    expect((await storage.list('proposals')).map((e) => e.id)).toEqual(['colemak']);
  });
});

describe('a merged pull request and the app that reads it', () => {
  const MERGE = 'a'.repeat(40);
  const BUILD = 'b'.repeat(40);
  const PULL_API = 'https://api.github.com/repos/rafaelromao/layerbench/pulls/100';
  const COMPARE = `https://api.github.com/repos/rafaelromao/layerbench/compare/${MERGE}...${BUILD}`;

  afterEach(() => vi.unstubAllGlobals());

  /** GitHub's answers: the pull request, and how the build compares with its merge commit. */
  function github(pull: object, compare: { status?: number; body?: object } = {}) {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      const url = String(input);
      asked.push(url);
      if (url === PULL_API) return new Response(JSON.stringify(pull));
      if (url.startsWith(COMPARE)) {
        return new Response(JSON.stringify(compare.body ?? {}), { status: compare.status ?? 200 });
      }
      return new Response('{}', { status: 404 });
    });
    return asked;
  }
  const MERGED = { state: 'closed', merged: true, merge_commit_sha: MERGE };

  it('lands once this build carries the merge commit, and not before', async () => {
    for (const status of ['identical', 'ahead']) {
      github(MERGED, { body: { status } });
      expect(await readPullState(COLEMAK.url, 'bundled', BUILD)).toBe('merged');
    }
    // The build was made from main before the merge, or from another line of it.
    for (const status of ['behind', 'diverged']) {
      github(MERGED, { body: { status } });
      expect(await readPullState(COLEMAK.url, 'bundled', BUILD)).toBe('landing');
    }
  });

  it('asks nothing of a build that was not made from a commit, such as a local one', async () => {
    const asked = github(MERGED);
    expect(await readPullState(COLEMAK.url, 'bundled', '')).toBe('merged');
    expect(asked).toEqual([PULL_API]);
  });

  it('is unknown, and the copy kept, when GitHub cannot say which commits the build has', async () => {
    github(MERGED, { status: 403 });
    expect(await readPullState(COLEMAK.url, 'bundled', BUILD)).toBe('unknown');
    github({ state: 'closed', merged: true });
    expect(await readPullState(COLEMAK.url, 'bundled', BUILD)).toBe('unknown');
    github(MERGED, { body: { status: 'sideways' } });
    expect(await readPullState(COLEMAK.url, 'bundled', BUILD)).toBe('unknown');
  });

  it('is merged at once for a community layout, whose file the app reads with no deploy', async () => {
    // Its pull request is into the data branch, whose commits no build of main has in its history:
    // the comparison would say diverged for ever, and the copy would never go.
    const asked = github(MERGED, { body: { status: 'diverged' } });
    expect(await readPullState(COLEMAK.url, 'community', BUILD)).toBe('merged');
    expect(asked).toEqual([PULL_API]);
  });

  it('keeps the copy when the build commit is no commit, rather than taking it for a local build', async () => {
    for (const build of ['abc123', `${'b'.repeat(39)}`, 'main']) {
      const asked = github(MERGED, { body: { status: 'ahead' } });
      expect(await readPullState(COLEMAK.url, 'bundled', build)).toBe('unknown');
      expect(asked).toEqual([PULL_API]);
    }
  });

  it('is asked about only a pull request that is merged', async () => {
    const asked = github({ state: 'closed', merged: false });
    expect(await readPullState(COLEMAK.url, 'bundled', BUILD)).toBe('closed');
    github({ state: 'open', merged: false });
    expect(await readPullState(COLEMAK.url, 'bundled', BUILD)).toBe('open');
    expect(asked).toEqual([PULL_API]);
  });
});

describe('saving the copy of a proposal again', () => {
  const NEW = 'https://github.com/rafaelromao/layerbench/pull/102';

  async function withColemak() {
    const storage = freshStorage();
    await recordProposal(storage, 'colemak', COLEMAK);
    const sent: Proposal[] = [];
    const send = async (proposal: Proposal) => {
      sent.push(proposal);
      return { kind: 'sent' as const, url: proposal.url ?? COLEMAK.url, reused: true };
    };
    return { storage, sent, send };
  }

  it('sends it again while its pull request is open, or cannot be read', async () => {
    for (const now of ['open', 'unknown'] as const) {
      const { storage, sent, send } = await withColemak();
      const followed = await followProposal(storage, 'colemak', 'colemak', send, async () => now);
      expect(followed).toMatchObject({ kind: 'sent', proposal: COLEMAK });
      expect(sent).toEqual([COLEMAK]);
      expect(await proposalOf(storage, 'colemak')).toEqual(COLEMAK);
    }
  });

  it('keeps the pull request GitHub answers with, and moves to where the copy went', async () => {
    const { storage } = await withColemak();
    const renewed = async () => ({ kind: 'sent' as const, url: NEW, reused: false });
    await followProposal(storage, 'colemak', 'my-colemak', renewed, async () => 'open');
    expect(await proposalOf(storage, 'colemak')).toBeNull();
    expect(await proposalOf(storage, 'my-colemak')).toEqual({ ...COLEMAK, url: NEW });
  });

  it('is settled instead, sending nothing, once its pull request is merged or closed', async () => {
    // Merged is merged to a copy saved again, whether or not this app has the change yet.
    for (const now of ['merged', 'landing', 'closed'] as const) {
      const { storage, sent, send } = await withColemak();
      await storage.put('layouts', 'colemak', { format: 'layerbench/layout@1', name: 'Colemak' });
      const followed = await followProposal(storage, 'colemak', 'colemak', send, async () => now);
      expect(followed).toEqual({
        kind: 'done',
        proposal: COLEMAK,
        state: now === 'landing' ? 'merged' : now,
      });
      expect(sent).toEqual([]);
      expect(await storage.list('proposals')).toEqual([]);
      // The copy was just saved: it stays, an ordinary custom layout.
      expect((await storage.list('layouts')).map((e) => e.id)).toEqual(['colemak']);
    }
  });

  it('sends one not sent yet, reading no pull request, and keeps the one it opens', async () => {
    const { storage, sent } = await withColemak();
    await recordProposal(storage, 'colemak', { ...COLEMAK, url: null });
    const opened = async (proposal: Proposal) => {
      sent.push(proposal);
      return { kind: 'sent' as const, url: NEW, reused: false };
    };
    const state = async () => {
      throw new Error('no pull request to read');
    };
    await followProposal(storage, 'colemak', 'colemak', opened, state);
    expect(sent).toHaveLength(1);
    expect(await proposalOf(storage, 'colemak')).toEqual({ ...COLEMAK, url: NEW });
  });

  it('is done with one never sent once the server refuses it, and keeps one sent', async () => {
    const { storage } = await withColemak();
    const refuse = async () => ({
      kind: 'refused' as const,
      reason: 'the layout does not compile',
    });
    // Sent before, its pull request open: a refused update leaves it as it was.
    expect(
      await followProposal(storage, 'colemak', 'colemak', refuse, async () => 'open'),
    ).toMatchObject({ kind: 'sent' });
    expect(await proposalOf(storage, 'colemak')).toEqual(COLEMAK);
    // Never sent: refused, it would be refused again, and the copy is one's own.
    await recordProposal(storage, 'colemak', { ...COLEMAK, url: null });
    expect(await followProposal(storage, 'colemak', 'colemak', refuse)).toEqual({
      kind: 'refused',
      proposal: { ...COLEMAK, url: null },
      reason: 'the layout does not compile',
    });
    expect(await proposalOf(storage, 'colemak')).toBeNull();
  });

  it('is nothing for a custom layout that is not a proposal', async () => {
    const { storage, send } = await withColemak();
    expect(await followProposal(storage, 'breeze', 'breeze', send)).toEqual({ kind: 'none' });
  });
});

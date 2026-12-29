import { bundledLayout, type Layout, type StorageAdapter } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import type { SubmitOutcome } from '../auth/github-session.js';
import type { SaveOptions } from '../custom/save-new.js';
import {
  type Proposal,
  type PullState,
  proposalOf,
  recordProposal,
} from '../proposals/proposals.js';
import { fakeSync, syncingStorage } from '../test/fake-sync.js';
import { loggedStorage } from '../test/logged-storage.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { seedVariant } from '../test/variants.js';
import { moveVariants } from '../variants/variants.js';
import { openLayout } from './open.js';
import { duplicateLayout, followSave, promoteVariant, saveLayout } from './save-layout.js';
import type { DuplicateResult, SaveResult } from './session.js';

/**
 * Analyze's Save and Save as copy, apart from the page. Each row is what the code inline in
 * `Workbench.tsx` did before it was taken out: what is asked of the session, of the store and of the
 * sign-in server, in order, in one log with the ports, and what comes of it.
 */

const PULL = 'https://github.com/rafaelromao/layerbench/pull/100';
const plain: Layout = { ...(bundledLayout('qwerty') as Layout), id: 'plain', name: 'Plain' };

/** A session's `save`, answering `result`, each call logged with its layout's name and options. */
function saving(log: string[], result: SaveResult) {
  const calls: { layout: Layout; opts?: SaveOptions }[] = [];
  const save = async (layout: Layout, opts?: SaveOptions) => {
    log.push(`save ${layout.name} ${JSON.stringify(opts)}`);
    calls.push({ layout, opts });
    return result;
  };
  return { save, calls };
}

describe('saveLayout', () => {
  it('saves the layout in hand itself when no name is asked for, and says where', async () => {
    const log: string[] = [];
    const { save, calls } = saving(log, { ok: true, id: 'plain', leftBehind: false });
    const outcome = await saveLayout({ save }, { layout: plain });
    expect(log).toEqual(['save Plain {}']);
    expect(calls[0].layout).toBe(plain);
    expect(outcome).toEqual({
      kind: 'saved',
      id: 'plain',
      from: plain,
      layout: plain,
      leftBehind: false,
    });
    // The editor compares them by identity: the layout saved is the one in hand.
    if (outcome.kind !== 'saved') throw new Error('not saved');
    expect(outcome.layout).toBe(plain);
    expect(outcome.from).toBe(plain);
  });

  it('saves the layout in hand itself under its own name asked for again', async () => {
    const log: string[] = [];
    const { save, calls } = saving(log, { ok: true, id: 'plain', leftBehind: false });
    const outcome = await saveLayout({ save }, { layout: plain, name: 'Plain' });
    expect(calls[0].layout).toBe(plain);
    if (outcome.kind !== 'saved') throw new Error('not saved');
    expect(outcome.layout).toBe(plain);
  });

  it('saves a layout of its own under another name, from the one in hand', async () => {
    const log: string[] = [];
    const { save, calls } = saving(log, { ok: true, id: 'gust', leftBehind: true });
    const outcome = await saveLayout(
      { save },
      { layout: plain, name: 'Gust', opts: { overwrite: 'gust' } },
    );
    expect(log).toEqual(['save Gust {"overwrite":"gust"}']);
    expect(calls[0].layout).not.toBe(plain);
    expect(calls[0].layout).toEqual({ ...plain, name: 'Gust' });
    if (outcome.kind !== 'saved') throw new Error('not saved');
    expect(outcome).toMatchObject({ id: 'gust', leftBehind: true });
    expect(outcome.from).toBe(plain);
    expect(outcome.layout).toBe(calls[0].layout);
  });

  it('asks again where another custom layout has the name, offering to overwrite it', async () => {
    const taken = { id: 'gust', name: 'Gust' };
    const { save } = saving([], { ok: false, reason: 'name-taken', taken, error: 'taken' });
    expect(await saveLayout({ save }, { layout: plain, name: 'Gust' })).toEqual({
      kind: 'name-taken',
      layout: { ...plain, name: 'Gust' },
      taken,
      overwrite: true,
    });
  });

  it('asks only for another name where an overwrite was refused', async () => {
    const taken = { id: 'gust', name: 'Gust' };
    const { save } = saving([], { ok: false, reason: 'name-taken', taken, error: 'taken' });
    expect(
      await saveLayout({ save }, { layout: plain, name: 'Gust', opts: { overwrite: 'gust' } }),
    ).toMatchObject({ kind: 'name-taken', overwrite: false });
  });

  it('says when someone else changed the layout stored, or the save failed', async () => {
    const conflict = saving([], { ok: false, reason: 'conflict', error: 'sha' });
    expect(await saveLayout(conflict, { layout: plain })).toEqual({ kind: 'conflict' });
    const failed = saving([], { ok: false, reason: 'failed', error: 'quota exceeded' });
    expect(await saveLayout(failed, { layout: plain })).toEqual({
      kind: 'failed',
      error: 'quota exceeded',
    });
  });
});

/** Proposals seeded in a store, the store logged from then on. */
async function storeWith(log: string[], proposals: Record<string, Proposal>) {
  const memory = new MemoryStorage();
  for (const [id, proposal] of Object.entries(proposals))
    await recordProposal(memory, id, proposal);
  return { memory, storage: loggedStorage(log, memory) };
}

/** The ports a follow needs, each logged: the sign-in server answering `answer`, GitHub `state`. */
function followPorts(
  log: string[],
  storage: ReturnType<typeof loggedStorage>,
  answer: SubmitOutcome = { kind: 'sent', url: PULL, reused: true },
  state: PullState = 'open',
) {
  const docs: Record<string, unknown>[] = [];
  return {
    docs,
    ports: {
      storage,
      proposeChange: async (target: Proposal['target'], doc: object) => {
        log.push(`propose ${target.kind}/${target.id}`);
        docs.push(doc as Record<string, unknown>);
        return answer;
      },
      proposalsChanged: () => log.push('proposals changed'),
      pullState: async (url: string) => {
        log.push(`pull ${url}`);
        return state;
      },
    },
  };
}

const proposal = (url: string | null, name = 'Plain'): Proposal => ({
  name,
  target: { kind: 'bundled', id: 'qwerty' },
  url,
});

describe('followSave', () => {
  it('follows nothing for a layout saved where it was, with no proposal', async () => {
    const log: string[] = [];
    const { storage } = await storeWith(log, {});
    const { ports } = followPorts(log, storage);
    expect(await followSave(ports, { id: 'plain', storedAs: 'plain', layout: plain })).toEqual({
      kind: 'none',
    });
    expect(log).toEqual(['get proposals/plain']);
  });

  it('has nothing to follow for a variant, which no change is proposed from, and asks nothing', async () => {
    const log: string[] = [];
    const { storage } = await storeWith(log, {});
    const { ports } = followPorts(log, storage);
    const id = 'variant:v';
    expect(await followSave(ports, { id, storedAs: id, layout: plain })).toBeNull();
    expect(log).toEqual([]);
  });

  it('forgets nothing and follows nothing for a layout stored for the first time', async () => {
    const log: string[] = [];
    const { storage } = await storeWith(log, {});
    const { ports } = followPorts(log, storage);
    expect(await followSave(ports, { id: 'plain', storedAs: null, layout: plain })).toBeNull();
    expect(log).toEqual(['get proposals/plain']);
  });

  it('forgets a proposal kept under the id a first save takes, which is not this layout’s', async () => {
    const log: string[] = [];
    const { storage, memory } = await storeWith(log, { plain: proposal(null, 'Other') });
    const { ports } = followPorts(log, storage);
    expect(await followSave(ports, { id: 'plain', storedAs: null, layout: plain })).toBeNull();
    expect(log).toEqual(['get proposals/plain', 'delete proposals/plain', 'proposals changed']);
    expect(await proposalOf(memory, 'plain')).toBeNull();
  });

  it('sends this version to an open pull request, under the target’s id and the name proposed', async () => {
    const log: string[] = [];
    const { storage } = await storeWith(log, { plain: proposal(PULL, 'Proposed') });
    const { ports, docs } = followPorts(log, storage);
    const followed = await followSave(ports, { id: 'plain', storedAs: 'plain', layout: plain });
    expect(log).toEqual([
      'get proposals/plain',
      `pull ${PULL}`,
      'propose bundled/qwerty',
      'proposals changed',
    ]);
    expect(followed).toMatchObject({ kind: 'sent', outcome: { kind: 'sent', url: PULL } });
    expect(docs[0]).toMatchObject({ id: 'qwerty', name: 'Proposed' });
  });

  it('moves the proposal with a rename, after forgetting the one the new id had', async () => {
    const log: string[] = [];
    const { storage, memory } = await storeWith(log, {
      plain: proposal(PULL),
      breeze: proposal(null, 'Stale'),
    });
    const { ports } = followPorts(log, storage);
    const followed = await followSave(ports, { id: 'breeze', storedAs: 'plain', layout: plain });
    expect(log).toEqual([
      'get proposals/breeze',
      'delete proposals/breeze',
      'proposals changed',
      'get proposals/plain',
      `pull ${PULL}`,
      'propose bundled/qwerty',
      'get proposals/breeze',
      'put proposals/breeze',
      'delete proposals/plain',
      'proposals changed',
    ]);
    expect(followed).toMatchObject({ kind: 'sent', proposal: proposal(PULL) });
    expect(await proposalOf(memory, 'breeze')).toEqual(proposal(PULL));
  });

  it('sends one never sent, and keeps the pull request it opens', async () => {
    const log: string[] = [];
    const { storage, memory } = await storeWith(log, { plain: proposal(null) });
    const { ports } = followPorts(log, storage);
    await followSave(ports, { id: 'plain', storedAs: 'plain', layout: plain });
    expect(log).toEqual([
      'get proposals/plain',
      'propose bundled/qwerty',
      'get proposals/plain',
      'put proposals/plain',
      'proposals changed',
    ]);
    expect(await proposalOf(memory, 'plain')).toEqual(proposal(PULL));
  });

  it('keeps the proposal as it was when the send fails', async () => {
    const log: string[] = [];
    const { storage } = await storeWith(log, { plain: proposal(PULL) });
    const failed: SubmitOutcome = { kind: 'failed', error: 'GitHub could not be reached' };
    const { ports } = followPorts(log, storage, failed);
    expect(await followSave(ports, { id: 'plain', storedAs: 'plain', layout: plain })).toEqual({
      kind: 'sent',
      proposal: proposal(PULL),
      outcome: failed,
    });
    expect(log).toEqual([
      'get proposals/plain',
      `pull ${PULL}`,
      'propose bundled/qwerty',
      'proposals changed',
    ]);
  });

  it('lets a proposal never sent go when the server refuses it', async () => {
    const log: string[] = [];
    const { storage } = await storeWith(log, { plain: proposal(null) });
    const refused: SubmitOutcome = { kind: 'refused', reason: 'it does not compile' };
    const { ports } = followPorts(log, storage, refused);
    expect(await followSave(ports, { id: 'plain', storedAs: 'plain', layout: plain })).toEqual({
      kind: 'refused',
      proposal: proposal(null),
      reason: 'it does not compile',
    });
    expect(log).toEqual([
      'get proposals/plain',
      'propose bundled/qwerty',
      'delete proposals/plain',
      'proposals changed',
    ]);
  });

  it.each([
    ['merged', 'merged'],
    ['landing', 'merged'],
    ['closed', 'closed'],
  ] as const)('settles a pull request %s, sending nothing', async (state, settled) => {
    const log: string[] = [];
    const { storage } = await storeWith(log, { plain: proposal(PULL) });
    const { ports } = followPorts(log, storage, undefined, state);
    expect(await followSave(ports, { id: 'plain', storedAs: 'plain', layout: plain })).toEqual({
      kind: 'done',
      proposal: proposal(PULL),
      state: settled,
    });
    expect(log).toEqual([
      'get proposals/plain',
      `pull ${PULL}`,
      'delete proposals/plain',
      'proposals changed',
    ]);
  });

  it('swallows a store that cannot be read: nothing forgotten, nothing followed', async () => {
    const log: string[] = [];
    const { storage } = await storeWith(log, { plain: proposal(PULL) });
    storage.fail('get');
    const { ports } = followPorts(log, storage);
    expect(await followSave(ports, { id: 'breeze', storedAs: 'plain', layout: plain })).toBeNull();
    expect(log).toEqual(['get proposals/breeze', 'get proposals/plain']);
  });
});

describe('duplicateLayout', () => {
  const duplicating = (log: string[], result: DuplicateResult) => async (layout: Layout) => {
    log.push(`duplicate ${layout.name}`);
    return result;
  };

  it('saves the layout in hand as a copy under the name given', async () => {
    const log: string[] = [];
    const duplicate = duplicating(log, { ok: true, id: 'plain-copy' });
    expect(await duplicateLayout({ duplicate }, { layout: plain, name: 'Plain copy' })).toEqual({
      kind: 'saved',
    });
    expect(log).toEqual(['duplicate Plain copy']);
  });

  it('asks again where storage has a layout by the name', async () => {
    const taken = { id: 'plain-copy', name: 'Plain copy' };
    const duplicate = duplicating([], { ok: false, reason: 'name-taken', taken, error: 'taken' });
    expect(await duplicateLayout({ duplicate }, { layout: plain, name: 'Plain copy' })).toEqual({
      kind: 'name-taken',
      taken,
    });
  });

  it('says why a copy could not be saved', async () => {
    const duplicate = duplicating([], { ok: false, reason: 'failed', error: 'quota exceeded' });
    expect(await duplicateLayout({ duplicate }, { layout: plain, name: 'Plain copy' })).toEqual({
      kind: 'failed',
      error: 'quota exceeded',
    });
  });
});

describe('promoteVariant', () => {
  const asked = { layout: plain, name: 'Plain', storedId: 'variant:v' };
  /** The version of the variant as the editor opened it, which is the one stored. */
  const versionIn = async (storage: StorageAdapter) => {
    const opened = await openLayout('variant:v', storage);
    return opened.ok ? (opened.sha ?? null) : null;
  };
  /** A session that stores what it is asked to, in the store the variant is in, both in one log. */
  async function promoting(storage: StorageAdapter = new MemoryStorage()) {
    await seedVariant(storage, 'v', { base: 'qwerty', name: 'Plain' });
    const log: string[] = [];
    const logged = loggedStorage(log, storage);
    const duplicate = async (layout: Layout): Promise<DuplicateResult> => {
      log.push(`duplicate ${layout.name}`);
      return { ok: true, id: 'plain' };
    };
    const version = await versionIn(storage);
    return { log, logged, ports: { duplicate, storage: logged }, storage, version };
  }

  it('leaves the variant alone where it is to be kept', async () => {
    const { log, ports, storage, version } = await promoting();
    expect(await promoteVariant(ports, { ...asked, version, remove: false })).toEqual({
      kind: 'saved',
      variant: 'kept',
    });
    expect(log).toEqual(['duplicate Plain']);
    expect(await storage.list('variants')).toHaveLength(1);
  });

  it('removes the variant only once the custom layout is stored', async () => {
    const { log, ports, storage, version } = await promoting();
    expect(await promoteVariant(ports, { ...asked, version, remove: true })).toEqual({
      kind: 'saved',
      variant: 'removed',
    });
    expect(log).toEqual(['duplicate Plain', 'get variants/v', 'delete variants/v']);
    expect(await storage.list('variants')).toEqual([]);
  });

  it.each([
    [
      { ok: false, reason: 'failed', error: 'quota exceeded' },
      { kind: 'failed', error: 'quota exceeded' },
    ],
    [
      { ok: false, reason: 'name-taken', taken: { id: 'plain', name: 'Plain' }, error: 'taken' },
      { kind: 'name-taken', taken: { id: 'plain', name: 'Plain' } },
    ],
  ] as [DuplicateResult, object][])(
    'touches no variant where the custom layout is not stored: %o',
    async (result, outcome) => {
      const { log, ports, storage, version } = await promoting();
      const duplicate = async () => result;
      expect(
        await promoteVariant({ ...ports, duplicate }, { ...asked, version, remove: true }),
      ).toEqual(outcome);
      expect(log).toEqual([]);
      expect(await storage.list('variants')).toHaveLength(1);
    },
  );

  it('leaves the variant where the custom layout is only kept here, the account not having it yet', async () => {
    const unsentToAccount = (collection: string, id: string) =>
      `${collection}/${id}` === 'layouts/plain';
    const { log, ports, storage, version } = await promoting(
      syncingStorage(fakeSync({ unsentToAccount })),
    );
    expect(await promoteVariant(ports, { ...asked, version, remove: true })).toEqual({
      kind: 'saved',
      variant: 'left',
    });
    expect(log).toEqual(['duplicate Plain']);
    expect(await storage.list('variants')).toHaveLength(1);
  });

  it('leaves the variant another tab saved since it was opened, whose edits are not in the custom layout', async () => {
    const { ports, storage, version } = await promoting();
    await seedVariant(storage, 'v', { base: 'qwerty', name: 'Plain', description: 'since' });
    expect(await promoteVariant(ports, { ...asked, version, remove: true })).toEqual({
      kind: 'saved',
      variant: 'left',
    });
    // Moved to another layout only, it is as it was opened, and goes.
    const now = await versionIn(storage);
    await moveVariants(storage, 'qwerty', 'custom:mine');
    expect(await promoteVariant(ports, { ...asked, version: now, remove: true })).toMatchObject({
      variant: 'removed',
    });
  });

  it('says where the variant could not be removed', async () => {
    const { logged, ports, storage, version } = await promoting();
    logged.fail('delete');
    expect(await promoteVariant(ports, { ...asked, version, remove: true })).toEqual({
      kind: 'saved',
      variant: 'left',
    });
    expect(await storage.list('variants')).toHaveLength(1);
  });
});

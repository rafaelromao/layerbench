import { bundledLayout, type Layout } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import type { SubmitOutcome } from '../auth/github-session.js';
import type { SaveOptions } from '../custom/save-new.js';
import type { SaveResult } from '../layout-session/session.js';
import { loggedStorage } from '../test/logged-storage.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { type Proposal, proposalOf, recordProposal } from './proposals.js';
import { proposeCopy, sendProposal } from './propose-layout.js';

/**
 * Propose change, from Analyze, apart from the page. Each row is what the code inline in
 * `Workbench.tsx` did before it was taken out: what is asked of the session, of the store and of the
 * sign-in server, in order, in one log with the ports, and what comes of it, which the dialog shows.
 */

const PULL = 'https://github.com/rafaelromao/layerbench/pull/100';
const OTHER_PULL = 'https://github.com/rafaelromao/layerbench/pull/7';
/** Colemak names its author; Qwerty does not. */
const colemak = bundledLayout('colemak') as Layout;
const qwerty = bundledLayout('qwerty') as Layout;
const toColemak: Proposal['target'] = { kind: 'bundled', id: 'colemak' };

function saving(
  log: string[],
  result: SaveResult = { ok: true, id: 'colemak', leftBehind: false },
) {
  const calls: { layout: Layout; opts?: SaveOptions }[] = [];
  const save = async (layout: Layout, opts?: SaveOptions) => {
    log.push(`save ${layout.name} ${JSON.stringify(opts)}`);
    calls.push({ layout, opts });
    return result;
  };
  return { save, calls };
}

describe('proposeCopy', () => {
  it('saves the copy of the layout in hand itself, under its own name', async () => {
    const log: string[] = [];
    const { save, calls } = saving(log);
    const outcome = await proposeCopy({ save }, { source: toColemak, layout: colemak });
    expect(log).toEqual(['save Colemak {}']);
    expect(outcome).toEqual({ kind: 'saved', id: 'colemak', named: colemak, source: toColemak });
    // The editor marks the layout in hand saved, not saved as another: the very object.
    if (outcome.kind !== 'saved') throw new Error('not saved');
    expect(outcome.named).toBe(colemak);
    expect(calls[0].layout).toBe(colemak);
  });

  it('saves the copy under its own name given again as the copy’s', async () => {
    const { save } = saving([]);
    const outcome = await proposeCopy(
      { save },
      { source: toColemak, layout: colemak, copy: { name: 'Colemak' } },
    );
    if (outcome.kind !== 'saved') throw new Error('not saved');
    expect(outcome.named).toBe(colemak);
  });

  it('saves the copy under another name where a custom layout has the layout’s, or over it', async () => {
    const log: string[] = [];
    const { save, calls } = saving(log, { ok: true, id: 'my-colemak', leftBehind: false });
    const outcome = await proposeCopy(
      { save },
      {
        source: toColemak,
        layout: colemak,
        copy: { name: 'My Colemak', overwrite: 'my-colemak' },
      },
    );
    expect(log).toEqual(['save My Colemak {"overwrite":"my-colemak"}']);
    expect(outcome).toEqual({
      kind: 'saved',
      id: 'my-colemak',
      named: { ...colemak, name: 'My Colemak' },
      source: toColemak,
    });
    expect(calls[0].layout).not.toBe(colemak);
  });

  it('proposes nothing for a layout that is neither bundled nor community, before any other rule', async () => {
    const log: string[] = [];
    const { save } = saving(log);
    for (const layout of [colemak, { ...qwerty, name: 'Colemak' }]) {
      expect(await proposeCopy({ save }, { source: undefined, layout })).toEqual({
        kind: 'failed',
        error: 'this layout is not one of the Library',
      });
    }
    expect(log).toEqual([]);
  });

  it('refuses a change to a bundled layout under another bundled layout’s name, author or none', async () => {
    const log: string[] = [];
    const { save } = saving(log);
    // Qwerty names no author: the name is told first.
    expect(await proposeCopy({ save }, { source: toColemak, layout: qwerty })).toEqual({
      kind: 'refused',
      reason: 'another layout that comes with the app is called Qwerty',
    });
    expect(log).toEqual([]);
  });

  it('checks no name of a change to a community layout against the bundled ones', async () => {
    const log: string[] = [];
    const { save } = saving(log);
    const outcome = await proposeCopy(
      { save },
      { source: { kind: 'community', id: 'night-owl' }, layout: colemak },
    );
    expect(outcome).toMatchObject({ kind: 'saved' });
    expect(log).toEqual(['save Colemak {}']);
  });

  it('refuses a layout that names no author', async () => {
    const log: string[] = [];
    const { save } = saving(log);
    expect(
      await proposeCopy({ save }, { source: { kind: 'bundled', id: 'qwerty' }, layout: qwerty }),
    ).toEqual({ kind: 'refused', reason: 'it names no author; give it one in Settings first' });
    expect(log).toEqual([]);
  });

  it('asks the copy another name where a custom layout has it, and says why it was not saved', async () => {
    const taken = { id: 'colemak', name: 'Colemak' };
    const takenSave = saving([], { ok: false, reason: 'name-taken', taken, error: 'taken' });
    expect(await proposeCopy(takenSave, { source: toColemak, layout: colemak })).toEqual({
      kind: 'name-taken',
      taken,
    });
    const failed = saving([], { ok: false, reason: 'failed', error: 'quota exceeded' });
    expect(await proposeCopy(failed, { source: toColemak, layout: colemak })).toEqual({
      kind: 'unsaved',
      error: 'quota exceeded',
    });
    const conflict = saving([], { ok: false, reason: 'conflict', error: 'sha' });
    expect(await proposeCopy(conflict, { source: toColemak, layout: colemak })).toEqual({
      kind: 'unsaved',
      error: 'sha',
    });
  });
});

/** The ports a send needs, each logged, over `memory` logged from now on. */
function sendPorts(log: string[], memory: MemoryStorage, answer: SubmitOutcome) {
  const storage = loggedStorage(log, memory);
  const docs: Record<string, unknown>[] = [];
  return {
    storage,
    docs,
    ports: {
      storage,
      proposeChange: async (target: Proposal['target'], doc: object) => {
        log.push(`propose ${target.kind}/${target.id}`);
        docs.push(doc as Record<string, unknown>);
        return answer;
      },
      layoutsChanged: () => log.push('layouts changed'),
      proposalsChanged: () => log.push('proposals changed'),
    },
  };
}

const sent: SubmitOutcome = { kind: 'sent', url: PULL, reused: false };
const proposed = (url: string | null, target = toColemak): Proposal => ({
  name: 'Colemak',
  target,
  url,
});

describe('sendProposal', () => {
  it('keeps the proposal, sends it under the target’s id, then keeps its pull request', async () => {
    const log: string[] = [];
    const memory = new MemoryStorage();
    const { ports, docs } = sendPorts(log, memory, sent);
    expect(
      await sendProposal(ports, { id: 'colemak', source: toColemak, layout: colemak }),
    ).toEqual(sent);
    expect(log).toEqual([
      'get proposals/colemak',
      'get proposals/colemak',
      'put proposals/colemak',
      'propose bundled/colemak',
      'get proposals/colemak',
      'put proposals/colemak',
      'layouts changed',
      'proposals changed',
    ]);
    expect(docs[0]).toMatchObject({ id: 'colemak', name: 'Colemak' });
    expect(await proposalOf(memory, 'colemak')).toEqual(proposed(PULL));
  });

  it('proposes a renamed copy’s change under the layout’s name, kept beside the copy', async () => {
    const log: string[] = [];
    const memory = new MemoryStorage();
    const { ports, docs } = sendPorts(log, memory, sent);
    await sendProposal(ports, { id: 'my-colemak', source: toColemak, layout: colemak });
    expect(docs[0]).toMatchObject({ id: 'colemak', name: 'Colemak' });
    expect(await proposalOf(memory, 'my-colemak')).toEqual(proposed(PULL));
  });

  it('keeps the pull request already open for the same layout until the server answers', async () => {
    const log: string[] = [];
    const memory = new MemoryStorage();
    await recordProposal(memory, 'colemak', proposed(OTHER_PULL));
    const failed: SubmitOutcome = { kind: 'failed', error: 'GitHub could not be reached' };
    const { ports } = sendPorts(log, memory, failed);
    expect(
      await sendProposal(ports, { id: 'colemak', source: toColemak, layout: colemak }),
    ).toEqual(failed);
    expect(await proposalOf(memory, 'colemak')).toEqual(proposed(OTHER_PULL));
    expect(log).toEqual([
      'get proposals/colemak',
      'get proposals/colemak',
      'put proposals/colemak',
      'propose bundled/colemak',
      'proposals changed',
    ]);
  });

  it('keeps no pull request open for another layout', async () => {
    const memory = new MemoryStorage();
    await recordProposal(
      memory,
      'colemak',
      proposed(OTHER_PULL, { kind: 'bundled', id: 'qwerty' }),
    );
    const signedOut: SubmitOutcome = { kind: 'signed-out' };
    const { ports } = sendPorts([], memory, signedOut);
    expect(
      await sendProposal(ports, { id: 'colemak', source: toColemak, layout: colemak }),
    ).toEqual(signedOut);
    expect(await proposalOf(memory, 'colemak')).toEqual(proposed(null));
  });

  it('counts a proposal that cannot be read as none', async () => {
    const log: string[] = [];
    const memory = new MemoryStorage();
    await recordProposal(memory, 'colemak', proposed(OTHER_PULL));
    const { ports, storage } = sendPorts(log, memory, { kind: 'signed-out' });
    storage.fail('get', 1);
    await sendProposal(ports, { id: 'colemak', source: toColemak, layout: colemak });
    expect(await proposalOf(memory, 'colemak')).toEqual(proposed(null));
  });

  it('lets the proposal go when the server refuses it with nothing open, and says the copy stays', async () => {
    const log: string[] = [];
    const memory = new MemoryStorage();
    const { ports } = sendPorts(log, memory, { kind: 'refused', reason: 'it does not compile' });
    expect(
      await sendProposal(ports, { id: 'colemak', source: toColemak, layout: colemak }),
    ).toEqual({
      kind: 'refused',
      reason: 'it does not compile. Your copy is saved among your layouts',
    });
    expect(log).toEqual([
      'get proposals/colemak',
      'get proposals/colemak',
      'put proposals/colemak',
      'propose bundled/colemak',
      'get proposals/colemak',
      'delete proposals/colemak',
      'proposals changed',
    ]);
    expect(await proposalOf(memory, 'colemak')).toBeNull();
  });

  it('keeps following a pull request that is open when the server refuses the change', async () => {
    const log: string[] = [];
    const memory = new MemoryStorage();
    await recordProposal(memory, 'colemak', proposed(OTHER_PULL));
    const { ports } = sendPorts(log, memory, { kind: 'refused', reason: 'it does not compile' });
    expect(
      await sendProposal(ports, { id: 'colemak', source: toColemak, layout: colemak }),
    ).toMatchObject({ kind: 'refused' });
    expect(log).not.toContain('delete proposals/colemak');
    expect(log.at(-1)).toBe('proposals changed');
    expect(await proposalOf(memory, 'colemak')).toEqual(proposed(OTHER_PULL));
  });

  it('says the same of a refusal whose proposal could not be let go', async () => {
    const log: string[] = [];
    const memory = new MemoryStorage();
    const { ports, storage } = sendPorts(log, memory, {
      kind: 'refused',
      reason: 'it does not compile',
    });
    storage.fail('delete');
    expect(
      await sendProposal(ports, { id: 'colemak', source: toColemak, layout: colemak }),
    ).toEqual({
      kind: 'refused',
      reason: 'it does not compile. Your copy is saved among your layouts',
    });
    expect(log.slice(-2)).toEqual(['delete proposals/colemak', 'proposals changed']);
  });

  it('sends nothing when the proposal cannot be kept, and tells nothing changed', async () => {
    const log: string[] = [];
    const { ports, storage } = sendPorts(log, new MemoryStorage(), sent);
    storage.fail('put');
    await expect(
      sendProposal(ports, { id: 'colemak', source: toColemak, layout: colemak }),
    ).rejects.toThrow('put failed');
    expect(log).toEqual([
      'get proposals/colemak',
      'get proposals/colemak',
      'put proposals/colemak',
    ]);
  });

  it('tells nothing changed when the pull request cannot be kept once it is open', async () => {
    const log: string[] = [];
    const memory = new MemoryStorage();
    const { ports, storage } = sendPorts(log, memory, sent);
    const real = ports.proposeChange;
    ports.proposeChange = async (target, doc) => {
      const answer = await real(target, doc);
      storage.fail('put');
      return answer;
    };
    await expect(
      sendProposal(ports, { id: 'colemak', source: toColemak, layout: colemak }),
    ).rejects.toThrow('put failed');
    expect(log).toEqual([
      'get proposals/colemak',
      'get proposals/colemak',
      'put proposals/colemak',
      'propose bundled/colemak',
      'get proposals/colemak',
      'put proposals/colemak',
    ]);
  });
});

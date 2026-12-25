import {
  bundledLayout,
  type Layout,
  type StorageAdapter,
  StorageConflictError,
  toCanonicalJson,
} from '@layerbench/core';
import { describe, expect, it, vi } from 'vitest';
import * as analytics from '../analytics/client.js';
import { setCommunitySource } from '../community/community.js';
import { proposalOf, recordProposal } from '../proposals/proposals.js';
import { CompositeStorage } from '../storage/composite.js';
import type { Syncing } from '../storage/syncing.js';
import { branchWith, communityDoc } from '../test/community.js';
import { fakeSync, syncingStorage } from '../test/fake-sync.js';
import {
  carried,
  mapStore,
  opened,
  seed,
  session,
  settled,
  withCedilla,
} from '../test/layout-session.js';
import { MemoryLink } from '../test/memory-link.js';
import { memoryMarks } from '../test/memory-marks.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { encodeInline } from '../url/inline.js';
import { inlineRef } from '../url/params.js';
import { type Drafts, webDrafts } from './drafts.js';
import { keepLocalDraft } from './local-draft.js';
import { openLayout } from './open.js';
import { RouterLink } from './router-link.js';
import { createLayoutSession } from './session.js';

const ids = async (storage: MemoryStorage) =>
  (await storage.list('layouts')).map((e) => e.id).sort();

describe('Opening a layout', () => {
  it('counts one open when a saved layout is carried into its inline address', async () => {
    const track = vi.spyOn(analytics, 'track');
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const { s, link } = session('custom:mine', { storage });
    try {
      await opened(s);
      expect(link.current()).toMatch(/^inline:/);
      expect(track).toHaveBeenCalledTimes(1);
      expect(track).toHaveBeenLastCalledWith('layout_opened', {
        layoutType: 'custom',
        publicId: '',
      });
      link.visit('qwerty');
      await opened(s);
      expect(track).toHaveBeenCalledTimes(2);
      expect(track).toHaveBeenLastCalledWith('layout_opened', {
        layoutType: 'bundled',
        publicId: 'qwerty',
      });
    } finally {
      s.dispose();
      track.mockRestore();
    }
  });

  it('captures a reopened local draft as layout content, not its tab-only reference', async () => {
    const layout = { ...bundledLayout('qwerty')!, description: 'x'.repeat(2_000_001) };
    const ref = keepLocalDraft({ layout, storedId: null, source: null, unsaved: true });
    const { s } = session(ref);
    try {
      const state = await opened(s);
      s.edited(state.layout, true);
      const snapshot = await s.linkSnapshot();
      expect(snapshot?.ref).toMatch(/^inline:/);
      expect(snapshot?.tooLarge).toBe(true);
    } finally {
      s.dispose();
    }
  });

  it('keeps the current unsaved layout for navigation without waiting for its link', async () => {
    const { s, storage } = session('qwerty');
    try {
      const state = await opened(s);
      const layout = { ...state.layout, description: 'Unsaved change' };
      s.edited(layout, true);
      const ref = s.localSnapshot(state.opening);
      expect(ref).not.toBeNull();
      expect(await openLayout(ref!, storage)).toMatchObject({
        ok: true,
        layout,
        unsaved: true,
        source: { kind: 'bundled', id: 'qwerty' },
      });
    } finally {
      s.dispose();
    }
  });

  it('reuses a reopened local draft for navigation until it is edited again', async () => {
    const layout = { ...bundledLayout('qwerty')!, description: 'x'.repeat(2_000_001) };
    const ref = keepLocalDraft({ layout, storedId: null, source: null, unsaved: true });
    const { s } = session(ref);
    try {
      const state = await opened(s);
      s.edited(state.layout, true);
      expect(s.localSnapshot(state.opening)).toBe(ref);
    } finally {
      s.dispose();
    }
  });

  it.each(['mine', 'custom:mine'])(
    'keeps %s readable when the renamed reference cannot fit',
    async (ref) => {
      const storage = new MemoryStorage();
      await seed(storage, 'qwerty', 'mine', {
        name: 'Mine',
        description: 'x'.repeat(2_000_001),
      });
      const prefix = `${window.location.origin}/analyze?layout=${encodeURIComponent(ref)}#padding=`;
      const search = { layout: ref, padding: 'x'.repeat(2_097_147 - prefix.length) };
      let address = search;
      const link = new RouterLink(ref, search, (opts) => {
        const update = opts.search as unknown as (prev: typeof search) => typeof search;
        address = update(address);
        link.follow(address.layout, '/analyze', address);
      });
      const drafts = webDrafts(mapStore());
      const s = createLayoutSession({ storage: () => storage, drafts, link });
      const state = await opened(s);
      expect(await s.save({ ...state.layout, name: `Renamed ${'x'.repeat(120)}` })).toMatchObject({
        ok: false,
        error: expect.stringMatching(/shorter name/i),
      });
      expect(address.padding).toBe(search.padding);
      expect((await opened(session(address.layout, { storage }).s)).layout.name).toBe('Mine');
      expect(await ids(storage)).toEqual(['mine']);
      s.dispose();
    },
  );

  it.each([false, true])(
    'retires a saved ID only after a replacement lands (interrupted: %s)',
    async (interrupted) => {
      const storage = new MemoryStorage();
      await seed(storage, 'qwerty', 'mine', { name: 'Mine', description: 'x'.repeat(2_000_001) });
      let address = { layout: 'custom:mine', padding: 'embedded' };
      const link = new RouterLink(address.layout, address, (opts) => {
        const update = opts.search as unknown as (prev: typeof address) => typeof address;
        address = update(address);
        link.follow(address.layout, '/analyze', address, true);
      });
      const s = createLayoutSession({ storage: () => storage, drafts: webDrafts(null), link });
      const state = await opened(s);
      const put = storage.put.bind(storage);
      vi.spyOn(storage, 'put').mockImplementation(async (...args) => {
        if (interrupted) {
          address = { ...address, padding: 'new-embedded' };
          link.follow(address.layout, '/analyze', address, true);
        }
        return put(...args);
      });
      const remove = storage.delete.bind(storage);
      const deleting = vi.spyOn(storage, 'delete').mockImplementation(async (...args) => {
        expect(address.layout).toBe('custom:renamed');
        return remove(...args);
      });
      expect(await s.save({ ...state.layout, name: 'Renamed' })).toMatchObject({
        ok: true,
        leftBehind: interrupted,
      });
      expect(deleting).toHaveBeenCalledTimes(interrupted ? 0 : 1);
      expect(address.padding).toBe(interrupted ? 'new-embedded' : 'embedded');
      const reload = session(address.layout, { storage }).s;
      expect((await opened(reload)).layout.name).toBe(interrupted ? 'Mine' : 'Renamed');
      reload.dispose();
      s.dispose();
    },
  );

  it('opens a bundled layout as a layout of its own, and writes nothing', async () => {
    const { s, link } = session('qwerty');
    const state = await opened(s);
    expect(state.layout.name).toBe('Qwerty');
    expect(state.storedId).toBeNull();
    expect(state.startsUnsaved).toBe(false);
    expect(link.writes).toEqual([]);
  });

  it('opens a custom layout, by `custom:` or by its id alone, and puts it in the link whole', async () => {
    for (const ref of ['custom:mine', 'mine']) {
      const storage = new MemoryStorage();
      await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
      const { s, link } = session(ref, { storage });
      const state = await opened(s);
      expect(state.storedId).toBe('mine');
      expect(state.pickedRef).toBe('custom:mine');
      // The link carries it whole, its id inside, so it opens for anyone it is sent to.
      expect(link.writes).toHaveLength(1);
      expect((await carried(link.current()))?.id).toBe('mine');
    }
  });

  it('says why a layout will not open', async () => {
    const { s } = session('custom:gone');
    expect(await settled(s)).toMatchObject({
      status: 'failed',
      error: 'layout gone is not saved here',
    });
  });

  it('opens again on a link it did not write, and on a layout picked, even the same one', async () => {
    const { s, link } = session('qwerty');
    const first = await opened(s);

    link.visit('colemak');
    const followed = await opened(s);
    expect(followed.layout.name).toBe('Colemak');
    expect(followed.opening).toBeGreaterThan(first.opening);

    await s.open('colemak');
    const picked = await opened(s);
    expect(picked.opening).toBeGreaterThan(followed.opening);
    expect(link.writes.at(-1)).toEqual({ ref: 'colemak', how: 'open' });
  });
});

describe('The link', () => {
  it('holds unsaved edits a moment after the last one, as a draft, and the custom layout once they are undone', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const { s, link, drafts } = session('custom:mine', { storage });
    const state = await opened(s);
    const clean = link.current();

    s.edited(state.layout, false);
    s.edited(withCedilla(state.layout), true);
    expect(link.current()).toBe(clean);
    await vi.waitFor(() => expect(link.current()).not.toBe(clean));
    expect(JSON.stringify(await carried(link.current()))).toContain('ç');
    expect(drafts.originOf(link.current())).toBe('mine');
    expect(s.getState()).toMatchObject({ pickedRef: link.current() });

    s.edited(state.layout, false);
    expect(link.current()).toBe(clean);
    // The links it wrote are its own: the layout was never opened again.
    expect(s.getState()).toMatchObject({ opening: state.opening, pickedRef: 'custom:mine' });
  });

  it('gives the link as it is about to be, a draft not yet written included', async () => {
    const { s, link } = session('qwerty');
    const state = await opened(s);
    s.edited(withCedilla(state.layout), true);
    const ref = (await s.link())!;
    expect(JSON.stringify(await carried(ref))).toContain('ç');
    expect(link.current()).toBe(ref);
  });
});

describe('Drafts', () => {
  it('reopens unsaved edits from their link still unsaved, and saves them as the layout they edit', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'qwerty-copy', { name: 'Qwerty copy' });
    const drafts = webDrafts(mapStore());
    const first = session('custom:qwerty-copy', { storage, drafts });
    const state = await opened(first.s);
    first.s.edited(withCedilla(state.layout), true);
    const draft = (await first.s.link())!;
    first.s.dispose();

    // The same link, opened again in this tab: a reload, Back.
    const again = session(draft, { storage, drafts });
    const reopened = await opened(again.s);
    expect(reopened.startsUnsaved).toBe(true);
    expect(reopened.storedId).toBe('qwerty-copy');
    again.s.edited(reopened.layout, true);
    expect(again.link.writes).toEqual([]);

    expect(await again.s.save(reopened.layout)).toEqual({
      ok: true,
      id: 'qwerty-copy',
      leftBehind: false,
    });
    again.s.edited(reopened.layout, false);
    expect(JSON.stringify(await carried(again.link.current()))).toContain('ç');
    expect(drafts.originOf(again.link.current())).toBeUndefined();
    expect(await ids(storage)).toEqual(['qwerty-copy']);
    expect(JSON.stringify((await storage.get('layouts', 'qwerty-copy'))?.doc)).toContain('ç');
  });

  it('remembers the bundled layout a draft was made from, across a reload, until it is saved', async () => {
    const storage = new MemoryStorage();
    const drafts = webDrafts(mapStore());
    const first = session('qwerty', { storage, drafts });
    const state = await opened(first.s);
    expect(state.source).toEqual({ kind: 'bundled', id: 'qwerty' });
    first.s.edited(withCedilla(state.layout), true);
    const draft = (await first.s.link())!;
    first.s.dispose();

    const again = session(draft, { storage, drafts });
    const reopened = await opened(again.s);
    expect(reopened).toMatchObject({
      startsUnsaved: true,
      source: { kind: 'bundled', id: 'qwerty' },
    });
    const copy = { ...reopened.layout, name: 'Qwerty copy' };
    expect(await again.s.save(copy)).toMatchObject({ ok: true, id: 'qwerty-copy' });
    // Saved, it is a custom layout of its own.
    expect(again.s.getState()).toMatchObject({ storedId: 'qwerty-copy', source: null });
  });

  it('opens a draft another tab made as the custom layout it is an edit of, unsaved, and saves over it', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'qwerty-copy', { name: 'Qwerty copy' });
    const first = session('custom:qwerty-copy', { storage });
    first.s.edited(withCedilla((await opened(first.s)).layout), true);
    const draft = (await first.s.link())!;

    const other = session(draft, { storage });
    const elsewhere = await opened(other.s);
    expect(elsewhere).toMatchObject({ startsUnsaved: true, storedId: 'qwerty-copy' });
    // Its link is the draft, not the custom layout's: the picker shows what is open.
    expect(elsewhere.pickedRef).toBe(draft);
    expect(await other.s.save(elsewhere.layout)).toMatchObject({ ok: true, id: 'qwerty-copy' });
    expect(await ids(storage)).toEqual(['qwerty-copy']);
    expect(JSON.stringify((await storage.get('layouts', 'qwerty-copy'))?.doc)).toContain('ç');
  });
});

describe('What a draft opened again is an edit of', () => {
  /** An edit of the layout `ref` opens, opened again from its link in the same tab. */
  async function reopened(ref: string, storage: StorageAdapter = new MemoryStorage()) {
    const drafts = webDrafts(mapStore());
    const first = session(ref, { storage, drafts });
    const state = await opened(first.s);
    first.s.edited(withCedilla(state.layout), true);
    const draft = (await first.s.link())!;
    first.s.dispose();
    const again = session(draft, { storage, drafts });
    const now = await opened(again.s);
    again.s.edited(now.layout, true);
    return { ...again, draft, before: state.layout, now };
  }

  it('is given back as it is stored, whose link the address then has', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const { s, link, draft, before, now } = await reopened('custom:mine', storage);
    expect(now).toMatchObject({ startsUnsaved: true, editsOf: 'custom:mine' });

    const original = (await s.original())!;
    expect(original.layout).toEqual(before);
    // Only read: the draft is still what is open.
    expect(link.current()).toBe(draft);
    expect(s.restoreClean(original.layout, 0, original)).toBe(true);
    s.edited(original.layout, false);
    expect(await carried(link.current())).toEqual(before);
    expect(s.getState()).toMatchObject({ storedId: 'mine', startsUnsaved: false });
    // The draft brought back by Undo is an edit again, with a link of its own.
    s.edited(now.layout, true);
    expect(JSON.stringify(await carried((await s.link())!))).toContain('ç');
  });

  it('is the bundled layout, or the one a link brought', async () => {
    const bundled = await reopened('qwerty');
    expect(bundled.now.editsOf).toBe('qwerty');
    expect((await bundled.s.original())?.layout).toEqual(bundled.before);

    const theirs = `inline:${await encodeInline({ ...(bundledLayout('qwerty') as Layout), id: 'theirs', name: 'Theirs' })}`;
    const sent = await reopened(theirs);
    expect(sent.now).toMatchObject({ storedId: null, source: null, editsOf: theirs });
    expect((await sent.s.original())?.layout).toEqual(sent.before);
  });

  it('is nothing once it is stored no more, and the draft stays', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const { s, link, draft } = await reopened('custom:mine', storage);
    await storage.delete('layouts', 'mine');
    expect(await s.original()).toBeNull();
    expect(link.current()).toBe(draft);
  });

  it('saves over a version stored since only what is an edit of it', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const { s, now } = await reopened('custom:mine', storage);
    // Saved from another tab meanwhile.
    await seed(storage, 'colemak', 'mine', { name: 'Mine' });
    const original = (await s.original())!;
    const newer = original.sha;
    expect(newer).not.toBe(now.version);
    expect(original.layout).not.toEqual(now.layout);
    s.restoreClean(original.layout, 0, original);
    s.edited(original.layout, false);
    expect(s.getState()).toMatchObject({ version: newer });
    // Undo brings back edits of the version before, which are weighed against that one.
    s.edited(now.layout, true);
    expect(s.getState()).toMatchObject({ version: now.version });
    // Redo gives the newer back, and another edit of it is one of the newer.
    s.edited(original.layout, false);
    s.edited(withCedilla(original.layout), true);
    expect(s.getState()).toMatchObject({ version: newer });
  });

  it('notices a version stored since when saving an edit made on what Undo brought back', async () => {
    // Both kept in this browser: the version read is what a save over another's is refused by.
    const storage = new CompositeStorage(new MemoryStorage(), null);
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const { s, now } = await reopened('custom:mine', storage);
    await seed(storage, 'colemak', 'mine', { name: 'Mine' });
    const theirs = JSON.stringify((await storage.get('layouts', 'mine'))?.doc);
    const original = (await s.original())!;
    s.restoreClean(original.layout, 0, original);
    s.edited(original.layout, false);
    s.edited(now.layout, true);
    const more = { ...now.layout, description: 'One more edit' };
    s.edited(more, true);
    expect(s.getState()).toMatchObject({ version: now.version });
    expect(await s.save(more)).toMatchObject({ ok: false });
    expect(JSON.stringify((await storage.get('layouts', 'mine'))?.doc)).toBe(theirs);
  });
});

describe('A custom layout sent by its link', () => {
  async function ownersLink(): Promise<string> {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine', author: 'Me' });
    const owner = session('custom:mine', { storage });
    await opened(owner.s);
    return owner.link.current();
  }

  it('opens for someone who has not got it as a layout of their own, saved beside nothing', async () => {
    const theirs = new MemoryStorage();
    const { s } = session(await ownersLink(), { storage: theirs });
    const state = await opened(s);
    expect(state.storedId).toBeNull();
    expect(await s.save(state.layout)).toMatchObject({ ok: true, id: 'mine' });
    expect((await theirs.get('layouts', 'mine'))?.doc).toMatchObject({
      name: 'Mine',
      author: 'Me',
    });
  });

  it('opens as the custom layout where it is saved with the same contents, and saves in place', async () => {
    const link = await ownersLink();
    const mine = new MemoryStorage();
    await seed(mine, 'qwerty', 'mine', { name: 'Mine', author: 'Me' });
    const { s } = session(link, { storage: mine });
    const state = await opened(s);
    expect(state).toMatchObject({ storedId: 'mine', pickedRef: 'custom:mine' });
    const edited = withCedilla(state.layout);
    s.edited(edited, true);
    expect(await s.save(edited)).toMatchObject({ ok: true, id: 'mine' });
    expect(await ids(mine)).toEqual(['mine']);
    expect(JSON.stringify((await mine.get('layouts', 'mine'))?.doc)).toContain('ç');
  });

  it('drafts the id a first save gave a layout, so its edits open elsewhere as it', async () => {
    const storage = new MemoryStorage();
    const first = session('qwerty', { storage });
    const state = await opened(first.s);
    first.s.edited(state.layout, true);
    expect(await first.s.save({ ...state.layout, name: 'Qwerty copy' })).toMatchObject({
      ok: true,
      id: 'qwerty-copy',
    });
    // The editor's layout still carries the bundled id; the draft carries the saved one.
    first.s.edited(withCedilla(state.layout), true);
    const draft = (await first.s.link())!;
    expect((await carried(draft))?.id).toBe('qwerty-copy');
    const elsewhere = await opened(session(draft, { storage }).s);
    expect(elsewhere).toMatchObject({ storedId: 'qwerty-copy', startsUnsaved: true });
  });

  it('drafts no id for a layout never saved here, so it opens as no custom layout', async () => {
    // A custom layout may have a bundled layout's id: a draft of the bundled one is not it.
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'qwerty', { name: 'QWERTY!', description: 'mine' });
    const first = session('qwerty', { storage });
    first.s.edited(withCedilla((await opened(first.s)).layout), true);
    const draft = (await first.s.link())!;
    expect((await carried(draft))?.id).toBeUndefined();
    const elsewhere = await opened(session(draft, { storage }).s);
    expect(elsewhere).toMatchObject({ storedId: null, source: null });
    expect((await storage.get('layouts', 'qwerty'))?.doc.description).toBe('mine');
  });

  // The owner's decision (2026-11-13): a layout carried whole is the custom layout of the id it
  // carries, however it differs, so Save saves over it rather than asking for a copy's name.
  it('opens as the custom layout of its id where that differs, unsaved, and saves over it', async () => {
    const link = await ownersLink();
    const theirs = new MemoryStorage();
    await seed(theirs, 'colemak', 'mine', { name: 'Mine' });
    const { s } = session(link, { storage: theirs });
    const state = await opened(s);
    expect(state).toMatchObject({ storedId: 'mine', startsUnsaved: true });
    expect(await s.save(state.layout)).toMatchObject({ ok: true, id: 'mine' });
    expect(await ids(theirs)).toEqual(['mine']);
    expect(JSON.stringify((await theirs.get('layouts', 'mine'))?.doc)).toBe(
      JSON.stringify(toCanonicalJson({ ...state.layout, id: 'mine' })),
    );
  });
});

// The owner's report (2026-11-29): Save on a saved custom layout asked for a copy's name. A link
// opened before storage could answer (signed out, the account not read yet, a new browser) makes
// the layout one of its own, and nothing looked again once the layout was there.
describe('A custom layout found after it opened', () => {
  /** The link of the custom layout `mine`, which a session on storage without it opens as no custom layout. */
  async function linkOfMine(): Promise<string> {
    const owners = new MemoryStorage();
    await seed(owners, 'qwerty', 'mine', { name: 'Mine', author: 'Me' });
    const owner = session('custom:mine', { storage: owners });
    await opened(owner.s);
    return owner.link.current();
  }

  it('is the layout saved under its id once storage has it, and Save saves over it', async () => {
    const theirs = new MemoryStorage();
    const { s } = session(await linkOfMine(), { storage: theirs });
    const state = await opened(s);
    expect(state.storedId).toBeNull();

    await seed(theirs, 'qwerty', 'mine', { name: 'Mine', author: 'Me' });
    expect(await s.recognize()).toBe('mine');
    expect(s.getState()).toMatchObject({ status: 'open', storedId: 'mine', source: null });

    expect(await s.save(state.layout)).toMatchObject({ ok: true, id: 'mine' });
    expect(await ids(theirs)).toEqual(['mine']);
  });

  it('is a layout of its own where storage has nothing under its id, which Save still makes', async () => {
    const theirs = new MemoryStorage();
    const { s } = session(await linkOfMine(), { storage: theirs });
    const state = await opened(s);
    expect(await s.recognize()).toBeNull();
    expect(s.getState()).toMatchObject({ storedId: null, source: null });
    expect(await ids(theirs)).toEqual([]);
    expect(await s.save(state.layout)).toMatchObject({ ok: true, id: 'mine' });
    expect(s.getState()).toMatchObject({ storedId: 'mine' });
  });

  it('says nothing while storage cannot be read, and finds the layout once it can', async () => {
    const theirs = new MemoryStorage();
    const { s } = session(await linkOfMine(), { storage: theirs });
    await opened(s);
    await seed(theirs, 'qwerty', 'mine', { name: 'Mine', author: 'Me' });
    const get = theirs.get.bind(theirs);
    theirs.get = async () => {
      throw new Error('offline');
    };
    expect(await s.recognize()).toBeNull();
    expect(s.getState()).toMatchObject({ storedId: null });
    theirs.get = get;
    expect(await s.recognize()).toBe('mine');
    expect(s.getState()).toMatchObject({ storedId: 'mine' });
  });

  it('has its id at once where it is already a custom layout, and reads nothing', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const { s } = session('custom:mine', { storage });
    await opened(s);
    const get = vi.spyOn(storage, 'get');
    expect(await s.recognize()).toBe('mine');
    expect(get).not.toHaveBeenCalled();
  });

  it('is never a bundled layout, though a custom layout has its id', async () => {
    // A custom layout may go by a bundled layout's id: saving the bundled one is not saving over it.
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'qwerty', { name: 'QWERTY!', description: 'mine' });
    const { s } = session('qwerty', { storage });
    await opened(s);
    expect(await s.recognize()).toBeNull();
    expect(s.getState()).toMatchObject({
      storedId: null,
      source: { kind: 'bundled', id: 'qwerty' },
    });
  });

  it('leaves a first save that failed to be tried again as it was', async () => {
    // Its copy may be in the browser already: taking another layout's id now would strand it.
    const theirs = new MemoryStorage();
    const { s } = session(await linkOfMine(), { storage: theirs });
    const state = await opened(s);
    const put = theirs.put.bind(theirs);
    theirs.put = async () => {
      throw new Error('disk full');
    };
    expect(await s.save(state.layout)).toMatchObject({ ok: false, reason: 'failed' });
    theirs.put = put;
    await seed(theirs, 'colemak', 'mine', { name: 'Mine' });
    expect(await s.recognize()).toBeNull();
    expect(s.getState()).toMatchObject({ storedId: null });
  });

  it('drops what a slow read finds once another layout has opened', async () => {
    const theirs = new MemoryStorage();
    const { s, link } = session(await linkOfMine(), { storage: theirs });
    await opened(s);
    await seed(theirs, 'qwerty', 'mine', { name: 'Mine', author: 'Me' });
    let release = () => {};
    let reading = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const out = new Promise<void>((resolve) => {
      reading = resolve;
    });
    const get = theirs.get.bind(theirs);
    theirs.get = async (collection, id) => {
      reading();
      await gate;
      return get(collection, id);
    };
    const pending = s.recognize();
    await out;
    // Back, or a followed link: another layout opens while the read is out.
    link.visit('colemak');
    await settled(s);
    release();
    expect(await pending).toBeNull();
    expect(s.getState()).toMatchObject({
      storedId: null,
      source: { kind: 'bundled', id: 'colemak' },
    });
  });

  it('drops what a slow read finds once the session is gone', async () => {
    const theirs = new MemoryStorage();
    const { s } = session(await linkOfMine(), { storage: theirs });
    await opened(s);
    await seed(theirs, 'qwerty', 'mine', { name: 'Mine', author: 'Me' });
    let release = () => {};
    let reading = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const out = new Promise<void>((resolve) => {
      reading = resolve;
    });
    const get = theirs.get.bind(theirs);
    theirs.get = async (collection, id) => {
      reading();
      await gate;
      return get(collection, id);
    };
    const pending = s.recognize();
    await out;
    s.dispose();
    release();
    expect(await pending).toBeNull();
    expect(s.getState()).toMatchObject({ storedId: null });
  });

  it('says nothing of the layout it was asked about once another has opened while it waited its turn', async () => {
    // The Workbench decides what Save does from the answer: it is of the layout Save was pressed on.
    const theirs = new MemoryStorage();
    await seed(theirs, 'qwerty', 'other', { name: 'Other' });
    const { s, link } = session(await linkOfMine(), { storage: theirs });
    const state = await opened(s);
    let release = () => {};
    let writing = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      writing = resolve;
    });
    const put = theirs.put.bind(theirs);
    theirs.put = async (collection, id, doc, opts) => {
      writing();
      await gate;
      return put(collection, id, doc, opts);
    };
    // A save under way keeps the question waiting its turn.
    const saving = s.save(state.layout);
    await started;
    const pending = s.recognize();
    link.visit('custom:other');
    await settled(s);
    release();
    await saving;
    expect(await pending).toBeNull();
    expect(s.getState()).toMatchObject({ storedId: 'other' });
  });

  it('says nothing while the layout is still opening', async () => {
    const theirs = new MemoryStorage();
    await seed(theirs, 'qwerty', 'mine', { name: 'Mine', author: 'Me' });
    const { s } = session(await linkOfMine(), { storage: theirs });
    expect(s.getState().status).toBe('opening');
    expect(await s.recognize()).toBeNull();
    expect((await opened(s)).storedId).toBe('mine');
  });

  // The owner's decision (2026-11-13), as on opening: what is carried is that custom layout with
  // changes not saved, and Save goes over it.
  it('is that layout with changes not saved where what is stored differs, and Save goes over it', async () => {
    const theirs = new MemoryStorage();
    const { s } = session(await linkOfMine(), { storage: theirs });
    const state = await opened(s);
    // What the editor reports once it has mounted, as the Workbench does.
    s.edited(state.layout, false);
    await seed(theirs, 'colemak', 'mine', { name: 'Mine' });
    expect(await s.recognize()).toBe('mine');
    expect(s.getState()).toMatchObject({ storedId: 'mine', startsUnsaved: true });
    // The editor still has what the link carried.
    expect(await s.save(state.layout)).toMatchObject({ ok: true, id: 'mine' });
    expect(await ids(theirs)).toEqual(['mine']);
    expect(JSON.stringify((await theirs.get('layouts', 'mine'))?.doc)).toBe(
      JSON.stringify(toCanonicalJson({ ...state.layout, id: 'mine' })),
    );
  });

  it('saves over the version it found, so one saved since is not overwritten unknowingly', async () => {
    const theirs = new MemoryStorage();
    const { s } = session(await linkOfMine(), { storage: theirs });
    const state = await opened(s);
    await seed(theirs, 'qwerty', 'mine', { name: 'Mine', author: 'Me' });
    const found = (await theirs.get('layouts', 'mine'))?.meta.sha;
    expect(found).toBeTruthy();
    expect(await s.recognize()).toBe('mine');
    const put = vi.spyOn(theirs, 'put');
    expect(await s.save(state.layout)).toMatchObject({ ok: true, id: 'mine' });
    // The accounts' storage turns the version a save is of into a conflict where another has come since.
    expect(put).toHaveBeenCalledWith(
      'layouts',
      'mine',
      expect.anything(),
      expect.objectContaining({ basedOn: found }),
    );
  });

  it('is no custom layout where the layout carries no id, or one that names no document', async () => {
    const { id: _id, ...noId } = bundledLayout('qwerty') as Layout;
    // `index` is the collection's own file: no document goes by it.
    for (const layout of [
      noId as Layout,
      { ...noId, id: 'Not a document id!' },
      { ...noId, id: 'index' },
    ]) {
      const theirs = new MemoryStorage();
      const { s } = session(inlineRef(await encodeInline(layout)), { storage: theirs });
      await opened(s);
      const get = vi.spyOn(theirs, 'get');
      expect(await s.recognize()).toBeNull();
      expect(get).not.toHaveBeenCalled();
    }
  });

  it('is the custom layout of the id it carries even where a bundled layout has that id', async () => {
    // As on opening: a layout carried whole, not a bundled layout opened by its id.
    const theirs = new MemoryStorage();
    const { s } = session(inlineRef(await encodeInline(bundledLayout('qwerty') as Layout)), {
      storage: theirs,
    });
    expect((await opened(s)).storedId).toBeNull();
    await seed(theirs, 'qwerty', 'qwerty', { name: 'QWERTY!' });
    expect(await s.recognize()).toBe('qwerty');
  });
});

describe('Saving what was read', () => {
  it('can save again after a send failed: the editor goes on from what was kept', async () => {
    const marks = memoryMarks();
    const local = new MemoryStorage('local');
    const remote = new MemoryStorage('github');
    await seed(local, 'qwerty', 'mine', { name: 'Mine' });
    await remote.put('layouts', 'mine', (await local.get('layouts', 'mine'))?.doc ?? {});
    const storage = new CompositeStorage(local, remote, marks);
    const put = remote.put.bind(remote);
    let down = true;
    remote.put = async (collection, id, doc, opts) => {
      if (down) throw new Error('GitHub responded 503');
      return put(collection, id, doc, opts);
    };
    const s = createLayoutSession(
      {
        storage: () => storage,
        drafts: webDrafts(mapStore()),
        link: new MemoryLink('custom:mine'),
      },
      { linkDelayMs: 5 },
    );
    const state = await opened(s);

    // The first save is kept though the send failed, and the retry is not refused as another's change.
    expect(await s.save({ ...state.layout, description: 'E1' })).toMatchObject({ ok: true });
    expect(await s.save({ ...state.layout, description: 'E2' })).toMatchObject({ ok: true });
    expect((await local.get('layouts', 'mine'))?.doc.description).toBe('E2');

    down = false;
    await storage.copyUp();
    expect((await remote.get('layouts', 'mine'))?.doc.description).toBe('E2');
  });

  it('says it is overwriting only where the user chose to overwrite another layout', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'taken', { name: 'Taken' });
    const put = vi.spyOn(storage, 'put');
    const { s } = session('qwerty', { storage });
    const state = await opened(s);
    // A plain first save of a layout under a free name is not an overwrite.
    await s.save({ ...state.layout, name: 'Free name' });
    expect(put.mock.calls.at(-1)?.[3]?.overwriting).toBeUndefined();
  });

  /** What `storage.put` was asked, as `basedOn`, by each save. */
  function basedOns(storage: MemoryStorage) {
    const put = vi.spyOn(storage, 'put');
    return () => put.mock.calls.map((c) => c[3]?.basedOn);
  }

  it('passes the version it opened with the save, not whatever is in storage by then', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const readAt = (await storage.get('layouts', 'mine'))?.meta.sha;
    const asked = basedOns(storage);
    const { s } = session('custom:mine', { storage });
    const state = await opened(s);
    // Another browser saves it meanwhile: the version the editor holds is the one it opened.
    await seed(storage, 'qwerty', 'mine', { name: 'Mine', description: 'from elsewhere' });
    s.edited(state.layout, false);
    await s.save({ ...state.layout, description: 'edited here' });
    expect(asked().at(-1)).toBe(readAt);
  });

  it('is an edit of what it saved, for the next save', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const asked = basedOns(storage);
    const { s } = session('custom:mine', { storage });
    const state = await opened(s);
    s.edited(state.layout, false);
    await s.save({ ...state.layout, description: 'one' });
    const saved = (await storage.get('layouts', 'mine'))?.meta.sha;
    await s.save({ ...state.layout, description: 'two' });
    expect(asked().at(-1)).toBe(saved);
  });

  it('passes nothing for a layout not saved yet, which is an edit of nothing', async () => {
    const storage = new MemoryStorage();
    const asked = basedOns(storage);
    const { s } = session('qwerty', { storage });
    const state = await opened(s);
    await s.save(state.layout);
    expect(asked().filter((b) => b !== undefined)).toEqual([]);
  });

  it('is an edit of what its first save wrote, for the next save', async () => {
    const storage = new MemoryStorage();
    const asked = basedOns(storage);
    const { s } = session('qwerty', { storage });
    const state = await opened(s);
    const first = await s.save(state.layout);
    if (!first.ok) throw new Error(first.error);
    const written = (await storage.get('layouts', first.id))?.meta.sha;
    await s.save({ ...state.layout, description: 'edited after' });
    expect(asked().at(-1)).toBe(written);
  });

  it('is refused by a second session opened before the first saved, and what was saved is kept', async () => {
    const marks = memoryMarks();
    const local = new MemoryStorage('local');
    await seed(local, 'qwerty', 'mine', { name: 'Mine' });
    // Offline, as every save of a signed-out phone is: nothing reaches the account, all of it waits.
    const storage = new CompositeStorage(local, null, marks);
    const open = (drafts: Drafts) =>
      createLayoutSession(
        { storage: () => storage, drafts, link: new MemoryLink('custom:mine') },
        { linkDelayMs: 5 },
      );
    const tabA = open(webDrafts(mapStore()));
    const tabB = open(webDrafts(mapStore()));
    const a = await opened(tabA);
    const b = await opened(tabB);

    // Tab B saves S2; tab A, opened before it, saves S3.
    expect(await tabB.save({ ...b.layout, description: 'S2' })).toMatchObject({ ok: true });
    const refused = await tabA.save({ ...a.layout, description: 'S3' });
    expect(refused).toMatchObject({ ok: false, reason: 'conflict' });
    expect((await local.get('layouts', 'mine'))?.doc.description).toBe('S2');

    // The tab that saved goes on from what it saved.
    expect(await tabB.save({ ...b.layout, description: 'S2b' })).toMatchObject({ ok: true });
    expect((await local.get('layouts', 'mine'))?.doc.description).toBe('S2b');
  });

  it('keeps the version a draft was made from, across a reload, and saves against that', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const readAt = (await storage.get('layouts', 'mine'))?.meta.sha;
    const drafts = webDrafts(mapStore());
    const first = session('custom:mine', { storage, drafts });
    const state = await opened(first.s);
    first.s.edited(withCedilla(state.layout), true);
    const draft = (await first.s.link())!;
    first.s.dispose();
    expect(drafts.shaOf(draft)).toBe(readAt);

    // The account moves on, and the draft is opened again from its link, as Back does.
    await seed(storage, 'qwerty', 'mine', { name: 'Mine', description: 'from elsewhere' });
    const asked = basedOns(storage);
    const again = session(draft, { storage, drafts });
    const reopened = await opened(again.s);
    again.s.edited(reopened.layout, true);
    await again.s.save(reopened.layout);
    expect(asked().at(-1)).toBe(readAt);
  });
});

describe('Saving', () => {
  it('stores a layout under the id its name gives, beside a custom one whose name slugs the same, and puts it in the link', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'qwerty', { name: 'QWERTY!', description: 'mine' });
    const { s, link } = session('qwerty', { storage });
    const state = await opened(s);
    s.edited(state.layout, false);
    expect(await s.save(state.layout)).toEqual({ ok: true, id: 'qwerty-2', leftBehind: false });
    expect((await storage.get('layouts', 'qwerty'))?.doc.description).toBe('mine');
    expect((await carried(link.current()))?.id).toBe('qwerty-2');
    expect(s.getState()).toMatchObject({ storedId: 'qwerty-2', pickedRef: 'custom:qwerty-2' });
  });

  it('makes no second layout of a name a custom one has: it overwrites that one when told to', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'qwerty', { description: 'mine' });
    const { s, link } = session('qwerty', { storage });
    const state = await opened(s);
    s.edited(state.layout, false);
    expect(await s.save(state.layout)).toMatchObject({
      ok: false,
      reason: 'name-taken',
      taken: { id: 'qwerty', name: 'Qwerty' },
    });
    expect((await storage.get('layouts', 'qwerty'))?.doc.description).toBe('mine');

    expect(await s.save(state.layout, { overwrite: 'qwerty' })).toEqual({
      ok: true,
      id: 'qwerty',
      leftBehind: false,
    });
    expect(await ids(storage)).toEqual(['qwerty']);
    expect((await storage.get('layouts', 'qwerty'))?.doc.description).not.toBe('mine');
    expect((await carried(link.current()))?.id).toBe('qwerty');
    expect(s.getState()).toMatchObject({ storedId: 'qwerty' });
  });

  it('has no custom layout behind a bundled one until it is saved: the first save is the copy', async () => {
    const storage = new MemoryStorage();
    const { s } = session('qwerty', { storage });
    const state = await opened(s);
    // The editor asks for the copy's name while this is null.
    expect(state.storedId).toBeNull();

    const copy = { ...state.layout, name: 'Qwerty copy' };
    expect(await s.save(copy)).toEqual({ ok: true, id: 'qwerty-copy', leftBehind: false });
    expect(await ids(storage)).toEqual(['qwerty-copy']);
    expect((await storage.get('layouts', 'qwerty-copy'))?.doc.name).toBe('Qwerty copy');
    expect(s.getState()).toMatchObject({ storedId: 'qwerty-copy' });

    // The copy is the layout now: saving it again asks nothing and makes no second card.
    const edited = withCedilla(copy);
    s.edited(edited, true);
    expect(await s.save(edited)).toEqual({ ok: true, id: 'qwerty-copy', leftBehind: false });
    expect(await ids(storage)).toEqual(['qwerty-copy']);
    expect(JSON.stringify((await storage.get('layouts', 'qwerty-copy'))?.doc)).toContain('ç');
  });

  it('finds the layout the browser wrote when a first save failed after that, and makes no second', async () => {
    // With a repository as well, the browser's copy is written first and the repository can fail.
    const storage = new MemoryStorage();
    const put = storage.put.bind(storage);
    storage.put = async (...args) => {
      await put(...args);
      throw new Error('offline');
    };
    const { s } = session('qwerty', { storage });
    const state = await opened(s);
    const copy = { ...state.layout, name: 'Mine' };
    expect(await s.save(copy)).toMatchObject({ ok: false, reason: 'failed', error: 'offline' });
    expect(s.getState()).toMatchObject({ storedId: null });

    storage.put = put;
    expect(await s.save(copy)).toEqual({ ok: true, id: 'mine', leftBehind: false });
    expect(await ids(storage)).toEqual(['mine']);
    expect(s.getState()).toMatchObject({ storedId: 'mine' });
  });

  it("moves the browser's copy of a failed first save to the name a retry gives", async () => {
    const storage = new MemoryStorage();
    const put = storage.put.bind(storage);
    storage.put = async (...args) => {
      await put(...args);
      throw new Error('offline');
    };
    const { s } = session('qwerty', { storage });
    const state = await opened(s);
    await s.save({ ...state.layout, name: 'Mine' });

    storage.put = put;
    expect(await s.save({ ...state.layout, name: 'Yours' })).toMatchObject({
      ok: true,
      id: 'yours',
    });
    expect(await ids(storage)).toEqual(['yours']);
  });

  it('leaves alone a different layout that has the id a failed first save took', async () => {
    // The repository could not be listed, so the id looked free; once it can be read, the layout
    // that is there is someone else's, and is not this one's to overwrite.
    const storage = new MemoryStorage();
    const put = storage.put.bind(storage);
    storage.put = async () => {
      throw new Error('offline');
    };
    const { s } = session('qwerty', { storage });
    const state = await opened(s);
    const copy = { ...state.layout, name: 'Mine' };
    expect(await s.save(copy)).toMatchObject({ ok: false });

    storage.put = put;
    await seed(storage, 'colemak', 'mine', { name: 'Theirs' });
    // Theirs only slugs as this one's id would: its name is not this one's.
    expect(await s.save(copy)).toEqual({ ok: true, id: 'mine-2', leftBehind: false });
    expect((await storage.get('layouts', 'mine'))?.doc.name).toBe('Theirs');
    expect(await ids(storage)).toEqual(['mine', 'mine-2']);
  });

  it('does not carry a failed first save over to the next layout opened', async () => {
    const storage = new MemoryStorage();
    const put = storage.put.bind(storage);
    const list = storage.list.bind(storage);
    let release: () => void = () => {};
    const held = new Promise<void>((r) => {
      release = r;
    });
    let holding = true;
    storage.list = async (...args) => {
      // Only the first save waits, before it has chosen its id.
      if (holding) {
        holding = false;
        await held;
      }
      return list(...args);
    };
    storage.put = async (...args) => {
      await put(...args);
      throw new Error('offline');
    };
    const { s } = session('qwerty', { storage });
    const state = await opened(s);
    const slow = s.save({ ...state.layout, name: 'Mine' });
    await vi.waitFor(() => expect(s.getState()).toMatchObject({ saving: true }));
    // Another layout is picked while that save waits for storage, and the save lands late.
    await s.open('colemak');
    const next = await opened(s);
    release();
    expect(await slow).toMatchObject({ ok: false });

    storage.put = put;
    // The late attempt is not this layout's: its first save is a layout of its own, and the one the
    // late save wrote is left where it is.
    expect(await s.save({ ...next.layout, name: 'Other' })).toEqual({
      ok: true,
      id: 'other',
      leftBehind: false,
    });
    expect(await ids(storage)).toEqual(['mine', 'other']);
  });

  it('takes a free id on a retry when nothing was written by the failed save', async () => {
    const storage = new MemoryStorage();
    const put = storage.put.bind(storage);
    storage.put = async () => {
      throw new Error('browser store full');
    };
    const { s } = session('qwerty', { storage });
    const state = await opened(s);
    expect(await s.save({ ...state.layout, name: 'Mine' })).toMatchObject({ ok: false });

    storage.put = put;
    expect(await s.save({ ...state.layout, name: 'Mine' })).toMatchObject({ ok: true, id: 'mine' });
    expect(await ids(storage)).toEqual(['mine']);
  });

  it('does the same for a layout carried in a link that is not saved here', async () => {
    const owner = new MemoryStorage();
    await seed(owner, 'qwerty', 'mine', { name: 'Mine' });
    const sent = session('custom:mine', { storage: owner });
    await opened(sent.s);

    const storage = new MemoryStorage();
    const { s } = session(sent.link.current(), { storage });
    const state = await opened(s);
    expect(state.storedId).toBeNull();

    expect(await s.save({ ...state.layout, name: 'Mine copy' })).toMatchObject({
      ok: true,
      id: 'mine-copy',
    });
    expect(s.getState()).toMatchObject({ storedId: 'mine-copy' });
    expect(await s.save({ ...state.layout, name: 'Mine copy' })).toMatchObject({
      ok: true,
      id: 'mine-copy',
    });
    expect(await ids(storage)).toEqual(['mine-copy']);
  });

  it('keeps the id its first save gave while the name keeps it, and saves there again', async () => {
    const storage = new MemoryStorage();
    const { s } = session('qwerty', { storage });
    const state = await opened(s);
    const renamed = { ...withCedilla(state.layout), name: 'Qwerty plus' };
    s.edited(renamed, true);
    expect(await s.save(renamed)).toMatchObject({ ok: true, id: 'qwerty-plus' });
    const again = { ...renamed, description: 'more' };
    s.edited(again, true);
    expect(await s.save(again)).toMatchObject({ ok: true, id: 'qwerty-plus' });
    expect(await ids(storage)).toEqual(['qwerty-plus']);
    expect((await storage.get('layouts', 'qwerty-plus'))?.doc.description).toBe('more');
  });

  it('keeps the compact reference current as a saved layout is renamed', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'qwerty-copy', { name: 'Qwerty copy' });
    const { s, link } = session('custom:qwerty-copy', { storage });
    const state = await opened(s);
    const renamed = { ...state.layout, name: 'Renamed layout' };
    const beforeDraft = link.current();
    s.edited(renamed, true);
    await vi.waitFor(() => expect(link.current()).not.toBe(beforeDraft));
    expect(await s.save(renamed)).toMatchObject({ ok: true, id: 'renamed-layout' });
    s.edited(renamed, false);

    expect(link.compactRef).toBe('custom:renamed-layout');
    expect((await carried(link.current()))?.name).toBe('Renamed layout');
  });

  it("moves a renamed layout to its new name's id, or beside one already there", async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'qwerty-copy', { name: 'Qwerty copy' });
    const { s } = session('custom:qwerty-copy', { storage });
    const state = await opened(s);
    expect(await s.save({ ...state.layout, name: 'My layout' })).toEqual({
      ok: true,
      id: 'my-layout',
      leftBehind: false,
    });
    expect(await ids(storage)).toEqual(['my-layout']);

    await seed(storage, 'colemak', 'theirs', { name: 'Theirs!' });
    expect(await s.save({ ...state.layout, name: 'Theirs' })).toMatchObject({ id: 'theirs-2' });
    expect(await ids(storage)).toEqual(['theirs', 'theirs-2']);
  });

  it("asks before renaming a layout to another's name, and overwrites that one when told to", async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    await seed(storage, 'colemak', 'magic-breeze', { name: 'Magic Breeze' });
    const { s } = session('custom:mine', { storage });
    const state = await opened(s);
    const renamed = { ...withCedilla(state.layout), name: 'magic breeze' };
    expect(await s.save(renamed)).toMatchObject({
      ok: false,
      reason: 'name-taken',
      taken: { id: 'magic-breeze', name: 'Magic Breeze' },
    });
    expect(await ids(storage)).toEqual(['magic-breeze', 'mine']);
    expect(s.getState()).toMatchObject({ storedId: 'mine' });

    expect(await s.save(renamed, { overwrite: 'magic-breeze' })).toEqual({
      ok: true,
      id: 'magic-breeze',
      leftBehind: false,
    });
    // The renamed layout is the one under that name now, and its old copy is gone.
    expect(await ids(storage)).toEqual(['magic-breeze']);
    expect((await storage.get('layouts', 'magic-breeze'))?.doc.name).toBe('magic breeze');
    expect(JSON.stringify((await storage.get('layouts', 'magic-breeze'))?.doc)).toContain('ç');
    expect(s.getState()).toMatchObject({ storedId: 'magic-breeze' });
  });

  it('removes what a failed first save wrote when the next one overwrites another layout', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'colemak', 'gust', { name: 'Gust' });
    const put = storage.put.bind(storage);
    storage.put = async (...args) => {
      await put(...args);
      throw new Error('offline');
    };
    const { s } = session('qwerty', { storage });
    const state = await opened(s);
    expect(await s.save({ ...state.layout, name: 'Foo' })).toMatchObject({ ok: false });
    storage.put = put;

    expect(await s.save({ ...state.layout, name: 'Gust' }, { overwrite: 'gust' })).toEqual({
      ok: true,
      id: 'gust',
      leftBehind: false,
    });
    expect(await ids(storage)).toEqual(['gust']);
  });

  it("overwrites the gists' layout of its name with one only the browser has, which then goes", async () => {
    const local = new MemoryStorage('local');
    const remote = new MemoryStorage('github');
    await seed(remote, 'colemak', 'mine', { name: 'Mine' });
    await seed(local, 'qwerty', 'mine-2', { name: 'Mine' });
    const storage = new CompositeStorage(local, remote);
    const link = new MemoryLink('custom:mine-2');
    const s = createLayoutSession(
      { storage: () => storage, drafts: webDrafts(mapStore()), link },
      { linkDelayMs: 5 },
    );
    const state = await opened(s);
    expect(state.storedId).toBe('mine-2');
    const edited = withCedilla(state.layout);
    expect(await s.save(edited)).toMatchObject({
      ok: false,
      reason: 'name-taken',
      taken: { id: 'mine' },
    });
    expect(await s.save(edited, { overwrite: 'mine' })).toEqual({
      ok: true,
      id: 'mine',
      leftBehind: false,
    });
    expect((await storage.list('layouts')).map((e) => e.id)).toEqual(['mine']);
    expect(JSON.stringify((await remote.get('layouts', 'mine'))?.doc)).toContain('ç');
  });

  it('saves again a layout that already shares its name with a duplicate made before', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'magic-breeze', { name: 'Magic Breeze' });
    // Made before stores refused a second of a name: the store is not asked what it holds.
    const list = storage.list.bind(storage);
    storage.list = async () => [];
    await seed(storage, 'qwerty', 'magic-breeze-6', { name: 'Magic Breeze' });
    storage.list = list;
    const { s } = session('custom:magic-breeze-6', { storage });
    const state = await opened(s);
    const edited = withCedilla(state.layout);
    expect(await s.save(edited)).toMatchObject({ ok: true, id: 'magic-breeze-6' });
  });

  it('says when the old copy of a renamed layout could not be removed', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'qwerty-copy', { name: 'Qwerty copy' });
    storage.delete = async () => {
      throw new Error('offline');
    };
    const { s } = session('custom:qwerty-copy', { storage });
    const state = await opened(s);
    expect(await s.save({ ...state.layout, name: 'My layout' })).toMatchObject({
      ok: true,
      id: 'my-layout',
      leftBehind: true,
    });
  });

  it('tells a conflict from another failure, and changes nothing on either', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const { s } = session('custom:mine', { storage });
    const state = await opened(s);
    const put = storage.put.bind(storage);
    storage.put = async () => {
      throw new StorageConflictError();
    };
    expect(await s.save(state.layout)).toMatchObject({ ok: false, reason: 'conflict' });
    storage.put = async () => {
      throw new Error('offline');
    };
    expect(await s.save(state.layout)).toMatchObject({
      ok: false,
      reason: 'failed',
      error: 'offline',
    });
    expect(s.getState()).toMatchObject({ storedId: 'mine', saving: false });
    storage.put = put;
  });

  it('saves one after another, so saving twice at once makes one layout', async () => {
    const storage = new MemoryStorage();
    const { s } = session('qwerty', { storage });
    const state = await opened(s);
    const [a, b] = await Promise.all([s.save(state.layout), s.save(state.layout)]);
    expect(a).toMatchObject({ ok: true, id: 'qwerty' });
    expect(b).toMatchObject({ ok: true, id: 'qwerty' });
    expect(await ids(storage)).toEqual(['qwerty']);
  });
});

describe('Duplicating', () => {
  it('stores the layout as a custom layout of its own, opens it, and leaves the one it came from as it was', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine', description: 'the original' });
    const { s, link } = session('custom:mine', { storage });
    const state = await opened(s);
    s.edited(state.layout, false);
    const original = JSON.stringify((await storage.get('layouts', 'mine'))?.doc);

    expect(await s.duplicate({ ...state.layout, name: 'Mine copy' })).toEqual({
      ok: true,
      id: 'mine-copy',
    });

    expect(await ids(storage)).toEqual(['mine', 'mine-copy']);
    expect((await storage.get('layouts', 'mine-copy'))?.doc).toMatchObject({
      id: 'mine-copy',
      name: 'Mine copy',
      description: 'the original',
    });
    expect(JSON.stringify((await storage.get('layouts', 'mine'))?.doc)).toBe(original);
    // The session is on the duplicate now, as a custom layout of its own with nothing unsaved: a
    // layout picked, and the link carries it whole.
    expect(s.getState()).toMatchObject({
      status: 'open',
      layout: { name: 'Mine copy' },
      storedId: 'mine-copy',
      pickedRef: 'custom:mine-copy',
      startsUnsaved: false,
    });
    expect(link.writes).toContainEqual({ ref: 'custom:mine-copy', how: 'open' });
    expect((await carried(link.current()))?.id).toBe('mine-copy');
  });

  it('is the layout it is given: edits nobody saved go with it, and not into the one it came from', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const { s } = session('custom:mine', { storage });
    const state = await opened(s);
    const edited = withCedilla(state.layout);
    s.edited(edited, true);

    expect(await s.duplicate({ ...edited, name: 'Mine copy' })).toMatchObject({ ok: true });

    expect(JSON.stringify((await storage.get('layouts', 'mine-copy'))?.doc)).toContain('ç');
    expect(JSON.stringify((await storage.get('layouts', 'mine'))?.doc)).not.toContain('ç');
    // Opened, the duplicate has them too, and nothing in it is waiting to be saved.
    expect(JSON.stringify(s.getState())).toContain('ç');
    expect(s.getState()).toMatchObject({ storedId: 'mine-copy', startsUnsaved: false });
  });

  it('makes a custom layout of a bundled one, which is stored nowhere', async () => {
    const storage = new MemoryStorage();
    const { s } = session('qwerty', { storage });
    const state = await opened(s);
    expect(state.storedId).toBeNull();

    expect(await s.duplicate({ ...state.layout, name: 'Qwerty copy' })).toEqual({
      ok: true,
      id: 'qwerty-copy',
    });

    expect(await ids(storage)).toEqual(['qwerty-copy']);
    // It is a custom layout of its own, whatever it was made from.
    expect(s.getState()).toMatchObject({ storedId: 'qwerty-copy', source: null });
  });

  it('makes a custom layout of a community one', async () => {
    setCommunitySource(branchWith(communityDoc('night-owl', 'Night owl')));
    try {
      const storage = new MemoryStorage();
      const { s } = session('community:night-owl', { storage });
      const state = await opened(s);
      expect(state.source).toEqual({ kind: 'community', id: 'night-owl' });

      expect(await s.duplicate({ ...state.layout, name: 'Night owl copy' })).toEqual({
        ok: true,
        id: 'night-owl-copy',
      });

      expect(await ids(storage)).toEqual(['night-owl-copy']);
      expect(s.getState()).toMatchObject({ storedId: 'night-owl-copy', source: null });
    } finally {
      setCommunitySource(branchWith());
    }
  });

  it('makes a custom layout of one a link carries whole, and leaves the sender’s alone', async () => {
    const owner = new MemoryStorage();
    await seed(owner, 'qwerty', 'mine', { name: 'Mine', author: 'Me' });
    const sender = session('custom:mine', { storage: owner });
    await opened(sender.s);
    const sent = sender.link.current();
    const theirs = new MemoryStorage();
    const { s } = session(sent, { storage: theirs });
    const state = await opened(s);
    expect(state.storedId).toBeNull();

    expect(await s.duplicate({ ...state.layout, name: 'Mine copy' })).toEqual({
      ok: true,
      id: 'mine-copy',
    });

    expect(await ids(theirs)).toEqual(['mine-copy']);
    expect((await theirs.get('layouts', 'mine-copy'))?.doc).toMatchObject({ author: 'Me' });
    expect(await ids(owner)).toEqual(['mine']);
  });

  it('makes a custom layout of a draft reopened from its own link, and leaves the layout it edits as saved', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const drafts = webDrafts(mapStore());
    const first = session('custom:mine', { storage, drafts });
    first.s.edited(withCedilla((await opened(first.s)).layout), true);
    const draft = (await first.s.link())!;
    first.s.dispose();

    const { s } = session(draft, { storage, drafts });
    const reopened = await opened(s);
    expect(reopened).toMatchObject({ startsUnsaved: true, storedId: 'mine' });

    expect(await s.duplicate({ ...reopened.layout, name: 'Mine copy' })).toEqual({
      ok: true,
      id: 'mine-copy',
    });

    expect(JSON.stringify((await storage.get('layouts', 'mine-copy'))?.doc)).toContain('ç');
    expect(JSON.stringify((await storage.get('layouts', 'mine'))?.doc)).not.toContain('ç');
    expect(s.getState()).toMatchObject({ storedId: 'mine-copy', startsUnsaved: false });
  });

  it('refuses a name another custom layout has, capitals and spacing aside and its own included, and changes nothing', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    await seed(storage, 'colemak', 'gust', { name: 'Gust' });
    const { s, link } = session('custom:mine', { storage });
    const state = await opened(s);
    const writes = link.writes.length;
    const stored = JSON.stringify((await storage.get('layouts', 'gust'))?.doc);

    expect(await s.duplicate({ ...state.layout, name: 'gust' })).toMatchObject({
      ok: false,
      reason: 'name-taken',
      taken: { id: 'gust', name: 'Gust' },
    });
    // A layout is no exception to the rule for its own name: the duplicate would be a second.
    expect(await s.duplicate({ ...state.layout, name: '  MINE ' })).toMatchObject({
      ok: false,
      reason: 'name-taken',
      taken: { id: 'mine', name: 'Mine' },
    });

    expect(await ids(storage)).toEqual(['gust', 'mine']);
    expect(JSON.stringify((await storage.get('layouts', 'gust'))?.doc)).toBe(stored);
    // Nothing opened: the session is on the layout it was, and the link was not written.
    expect(link.writes).toHaveLength(writes);
    expect(s.getState()).toMatchObject({
      opening: state.opening,
      storedId: 'mine',
      pickedRef: 'custom:mine',
      saving: false,
    });
  });

  it('says when it could not be stored, and opens nothing', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const { s, link } = session('custom:mine', { storage });
    const state = await opened(s);
    const writes = link.writes.length;
    storage.put = async () => {
      throw new Error('offline');
    };

    expect(await s.duplicate({ ...state.layout, name: 'Mine copy' })).toEqual({
      ok: false,
      reason: 'failed',
      error: 'offline',
    });

    expect(await ids(storage)).toEqual(['mine']);
    expect(link.writes).toHaveLength(writes);
    expect(s.getState()).toMatchObject({ opening: state.opening, storedId: 'mine', saving: false });
  });

  it('finds the layout the browser wrote when storing it failed after that, and makes no second', async () => {
    // With a repository as well, the browser's copy is written first and the repository can fail.
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const { s } = session('custom:mine', { storage });
    const state = await opened(s);
    const copy = { ...state.layout, name: 'Mine copy' };
    const put = storage.put.bind(storage);
    storage.put = async (...args) => {
      await put(...args);
      throw new Error('offline');
    };
    expect(await s.duplicate(copy)).toMatchObject({
      ok: false,
      reason: 'failed',
      error: 'offline',
    });
    expect(s.getState()).toMatchObject({ storedId: 'mine' });

    storage.put = put;
    expect(await s.duplicate(copy)).toEqual({ ok: true, id: 'mine-copy' });
    expect(await ids(storage)).toEqual(['mine', 'mine-copy']);
    expect(s.getState()).toMatchObject({ storedId: 'mine-copy' });
  });

  /** Make the next writes wait until `release` is called. */
  function held(storage: MemoryStorage) {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const put = storage.put.bind(storage);
    storage.put = async (...args) => {
      await gate;
      return put(...args);
    };
    return release;
  }

  it('says it is saving while the duplicate is being stored', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const { s } = session('custom:mine', { storage });
    const state = await opened(s);
    expect(state.saving).toBe(false);
    const release = held(storage);

    const duplicating = s.duplicate({ ...state.layout, name: 'Mine copy' });
    await vi.waitFor(() => expect(s.getState()).toMatchObject({ saving: true }));
    release();

    expect(await duplicating).toMatchObject({ ok: true });
    expect(s.getState()).toMatchObject({ storedId: 'mine-copy', saving: false });
  });

  it('runs after a save in flight, not alongside it', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const { s } = session('custom:mine', { storage });
    const state = await opened(s);
    const order: string[] = [];
    const put = storage.put.bind(storage);
    storage.put = async (...args) => {
      order.push(`start ${args[1]}`);
      await new Promise((resolve) => setTimeout(resolve, 10));
      const written = await put(...args);
      order.push(`end ${args[1]}`);
      return written;
    };

    await Promise.all([s.save(state.layout), s.duplicate({ ...state.layout, name: 'Mine copy' })]);

    expect(order).toEqual(['start mine', 'end mine', 'start mine-copy', 'end mine-copy']);
  });

  it('does not take over a layout the user opened meanwhile, though the duplicate is stored all the same', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const { s } = session('custom:mine', { storage });
    const state = await opened(s);
    const release = held(storage);

    const duplicating = s.duplicate({ ...state.layout, name: 'Mine copy' });
    await vi.waitFor(() => expect(s.getState()).toMatchObject({ saving: true }));
    await s.open('colemak');
    release();

    expect(await duplicating).toEqual({ ok: true, id: 'mine-copy' });
    expect(await ids(storage)).toEqual(['mine', 'mine-copy']);
    expect(s.getState()).toMatchObject({
      status: 'open',
      layout: { name: 'Colemak' },
      storedId: null,
    });
  });

  it('is no proposal’s copy: one kept under the id it is stored by, left by a layout since gone, is not its', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    await recordProposal(storage, 'mine-copy', {
      name: 'Mine copy',
      target: { kind: 'bundled', id: 'qwerty' },
      url: null,
    });
    const { s } = session('custom:mine', { storage });
    const state = await opened(s);

    expect(await s.duplicate({ ...state.layout, name: 'Mine copy' })).toMatchObject({
      ok: true,
      id: 'mine-copy',
    });

    expect(await proposalOf(storage, 'mine-copy')).toBeNull();
  });

  it('is still stored and opened when the proposals cannot be read', async () => {
    const storage = new MemoryStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const { s } = session('custom:mine', { storage });
    const state = await opened(s);
    const get = storage.get.bind(storage);
    storage.get = async (collection, id) => {
      if (collection === 'proposals') throw new Error('proposals unreadable');
      return get(collection, id);
    };

    expect(await s.duplicate({ ...state.layout, name: 'Mine copy' })).toEqual({
      ok: true,
      id: 'mine-copy',
    });

    expect(await ids(storage)).toEqual(['mine', 'mine-copy']);
    expect(s.getState()).toMatchObject({ storedId: 'mine-copy' });
  });
});

describe('Renaming a saved layout, signed in', () => {
  /** A layout saved in the browser and in the account, a session on it, and the stores. */
  async function renaming() {
    const marks = memoryMarks();
    const local = new MemoryStorage('local');
    const remote = new MemoryStorage('github');
    await seed(local, 'qwerty', 'mine', { name: 'Mine' });
    await remote.put('layouts', 'mine', (await local.get('layouts', 'mine'))?.doc ?? {});
    const storage = new CompositeStorage(local, remote, marks);
    const s = createLayoutSession(
      {
        storage: () => storage,
        drafts: webDrafts(mapStore()),
        link: new MemoryLink('custom:mine'),
      },
      { linkDelayMs: 5 },
    );
    return { s, storage, local, remote, marks, state: await opened(s) };
  }

  it('deletes the old copy once the new one is in the account', async () => {
    const { s, state, local, remote } = await renaming();
    expect(await s.save({ ...state.layout, name: 'Mine renamed' })).toMatchObject({
      ok: true,
      id: 'mine-renamed',
      leftBehind: false,
    });
    expect(await local.get('layouts', 'mine')).toBeNull();
    expect(await remote.get('layouts', 'mine')).toBeNull();
    expect(await remote.get('layouts', 'mine-renamed')).not.toBeNull();
  });

  it('keeps the old copy, here and in the account, while the new one is only kept here', async () => {
    const { s, state, local, remote } = await renaming();
    remote.put = async () => {
      throw new Error('GitHub responded 503');
    };
    expect(await s.save({ ...state.layout, name: 'Mine renamed' })).toMatchObject({
      ok: true,
      leftBehind: true,
    });
    expect(await local.get('layouts', 'mine')).not.toBeNull();
    expect(await remote.get('layouts', 'mine')).not.toBeNull();
    expect(await local.get('layouts', 'mine-renamed')).not.toBeNull();
  });

  it('keeps the old copy when the new id is one the account holds under a list that missed it', async () => {
    const { s, state, local, remote } = await renaming();
    await remote.put('layouts', 'foo', {
      ...(state.layout as object),
      name: 'Foo',
      id: 'foo',
    } as never);
    const list = remote.list.bind(remote);
    remote.list = async (collection) => (await list(collection)).filter((e) => e.id !== 'foo');

    expect(await s.save({ ...state.layout, name: 'Foo' })).toMatchObject({
      ok: true,
      leftBehind: true,
    });
    // Neither the laptop's layout nor this one's old copy is gone, and the new one waits to be asked about.
    expect((await remote.get('layouts', 'foo'))?.doc.name).toBe('Foo');
    expect(await remote.get('layouts', 'mine')).not.toBeNull();
    expect(await local.get('layouts', 'mine')).not.toBeNull();
  });

  it('still deletes the old copy while signed out, where nothing in the account is at stake', async () => {
    const marks = memoryMarks();
    const local = new MemoryStorage('local');
    await seed(local, 'qwerty', 'mine', { name: 'Mine' });
    const storage = new CompositeStorage(local, null, marks);
    const s = createLayoutSession(
      {
        storage: () => storage,
        drafts: webDrafts(mapStore()),
        link: new MemoryLink('custom:mine'),
      },
      { linkDelayMs: 5 },
    );
    const state = await opened(s);
    expect(await s.save({ ...state.layout, name: 'Mine renamed' })).toMatchObject({
      ok: true,
      leftBehind: false,
    });
    expect(await local.get('layouts', 'mine')).toBeNull();
  });
});

describe("Renaming a saved layout, as the storage's sync says", () => {
  /**
   * A layout saved in a store that works, whose sync says the renamed copy is not in the account
   * yet (`unsent`) or that it is: its answer about the new id alone decides what happens to the old
   * copy.
   */
  async function renaming(unsent: boolean) {
    const unsentToAccount = vi.fn<Syncing['unsentToAccount']>(
      (collection, id) => unsent && collection === 'layouts' && id === 'mine-renamed',
    );
    const storage = syncingStorage(fakeSync({ unsentToAccount }));
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const deleted = vi.spyOn(storage, 'delete');
    const { s } = session('custom:mine', { storage });
    return { s, storage, unsentToAccount, deleted, state: await opened(s) };
  }

  it('keeps the old copy while the sync says the new one is not in the account', async () => {
    const { s, state, storage, unsentToAccount, deleted } = await renaming(true);
    expect(await s.save({ ...state.layout, name: 'Mine renamed' })).toMatchObject({
      ok: true,
      id: 'mine-renamed',
      leftBehind: true,
    });
    expect(unsentToAccount).toHaveBeenCalledWith('layouts', 'mine-renamed');
    expect(deleted).not.toHaveBeenCalled();
    expect(await storage.get('layouts', 'mine')).not.toBeNull();
  });

  it('deletes the old copy once the sync says the new one is in the account', async () => {
    const { s, state, storage, unsentToAccount } = await renaming(false);
    expect(await s.save({ ...state.layout, name: 'Mine renamed' })).toMatchObject({
      ok: true,
      id: 'mine-renamed',
      leftBehind: false,
    });
    expect(unsentToAccount).toHaveBeenCalledWith('layouts', 'mine-renamed');
    expect(await storage.get('layouts', 'mine')).toBeNull();
  });
});

describe('Saving over another layout, signed in', () => {
  async function stores() {
    const local = new MemoryStorage('local');
    const remote = new MemoryStorage('github');
    await seed(local, 'qwerty', 'taken', { name: 'Taken' });
    await seed(local, 'qwerty', 'mine', { name: 'Mine' });
    await remote.put('layouts', 'taken', (await local.get('layouts', 'taken'))?.doc ?? {});
    await remote.put('layouts', 'mine', (await local.get('layouts', 'mine'))?.doc ?? {});
    const storage = new CompositeStorage(local, remote, memoryMarks());
    const open = (ref: string) =>
      createLayoutSession(
        { storage: () => storage, drafts: webDrafts(mapStore()), link: new MemoryLink(ref) },
        { linkDelayMs: 5 },
      );
    return { storage, local, remote, open };
  }

  it('says it is overwriting when a saved layout is renamed over another and the user chose to', async () => {
    const { storage, remote, open } = await stores();
    const put = vi.spyOn(storage, 'put');
    const s = open('custom:mine');
    const state = await opened(s);
    expect(await s.save({ ...state.layout, name: 'Taken' }, { overwrite: 'taken' })).toMatchObject({
      ok: true,
      id: 'taken',
    });
    expect(put).toHaveBeenCalledWith(
      'layouts',
      'taken',
      expect.anything(),
      expect.objectContaining({ overwriting: true }),
    );
    expect((await remote.get('layouts', 'taken'))?.doc.name).toBe('Taken');
  });

  it('says it too in the first save of a layout over another one of the same name', async () => {
    const { storage, open } = await stores();
    const put = vi.spyOn(storage, 'put');
    const s = open('qwerty');
    const state = await opened(s);
    expect(await s.save({ ...state.layout, name: 'Taken' }, { overwrite: 'taken' })).toMatchObject({
      ok: true,
      id: 'taken',
    });
    expect(put).toHaveBeenCalledWith(
      'layouts',
      'taken',
      expect.anything(),
      expect.objectContaining({ overwriting: true }),
    );
  });
});

describe('A draft reloaded after a send failed', () => {
  it('goes on from what the failed save kept, and is saved', async () => {
    const marks = memoryMarks();
    const local = new MemoryStorage('local');
    const remote = new MemoryStorage('github');
    await seed(local, 'qwerty', 'mine', { name: 'Mine' });
    await remote.put('layouts', 'mine', (await local.get('layouts', 'mine'))?.doc ?? {});
    const storage = new CompositeStorage(local, remote, marks);
    const put = remote.put.bind(remote);
    let down = true;
    remote.put = async (collection, id, doc, opts) => {
      if (down) throw new Error('GitHub responded 503');
      return put(collection, id, doc, opts);
    };
    const drafts = webDrafts(mapStore());
    const open = (ref: string) =>
      createLayoutSession(
        { storage: () => storage, drafts, link: new MemoryLink(ref) },
        { linkDelayMs: 5 },
      );
    const first = open('custom:mine');
    const state = await opened(first);
    // Save E1: the send fails, the save is kept. Then more edits, unsaved, as a draft.
    expect(await first.save({ ...state.layout, description: 'E1' })).toMatchObject({ ok: true });
    first.edited({ ...state.layout, description: 'E1 and more' }, true);
    const draft = (await first.link())!;
    first.dispose();

    // The tab is reloaded onto the draft, and the draft is saved.
    const again = open(draft);
    const reopened = await opened(again);
    again.edited(reopened.layout, true);
    expect(await again.save(reopened.layout)).toMatchObject({ ok: true });
    expect((await local.get('layouts', 'mine'))?.doc.description).toBe('E1 and more');

    down = false;
    await storage.copyUp();
    expect((await remote.get('layouts', 'mine'))?.doc.description).toBe('E1 and more');
  });
});

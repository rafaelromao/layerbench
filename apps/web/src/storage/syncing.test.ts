import type { StorageAdapter } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { fakeSync, syncingStorage } from '../test/fake-sync.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { CompositeStorage, saveDestination } from './composite.js';
import { GistAdapter } from './gist.js';
import { IndexedDbAdapter } from './indexeddb.js';
import { syncOf } from './syncing.js';

/** A storage seen through a proxy, as the tests' own wrap one: each member read off the storage. */
function proxied<T extends StorageAdapter>(storage: T): T {
  return new Proxy(storage, {
    get(target, prop) {
      const member = Reflect.get(target, prop);
      return typeof member === 'function' ? member.bind(target) : member;
    },
  });
}

describe("a storage's sync", () => {
  it('is the composite storage itself, the same each time it is asked', () => {
    const signedIn = new CompositeStorage(new MemoryStorage('local'), new MemoryStorage('github'));
    const signedOut = new CompositeStorage(new MemoryStorage('local'), null);
    expect(syncOf(signedIn)).toBe(signedIn);
    expect(syncOf(signedIn)).toBe(syncOf(signedIn));
    expect(syncOf(signedOut)).toBe(signedOut);
  });

  it('is nothing for a store of one place alone', () => {
    const ids = { get: () => undefined, set: () => {} };
    const stores: StorageAdapter[] = [
      new MemoryStorage(),
      new IndexedDbAdapter('layerbench-syncing'),
      new GistAdapter({ token: async () => 'token' }, ids),
    ];
    for (const storage of stores) expect(syncOf(storage), storage.id).toBeUndefined();
  });

  it("is the composite's through a proxy over it, and nothing through one over another", () => {
    const composite = new CompositeStorage(new MemoryStorage('local'), null);
    expect(syncOf(proxied(composite))).toBe(composite);
    expect(syncOf(proxied(new MemoryStorage()))).toBeUndefined();
  });

  it('is the storage itself for a kind of composite storage', () => {
    class Watched extends CompositeStorage {}
    const watched = new Watched(new MemoryStorage('local'), null);
    expect(syncOf(watched)).toBe(watched);
  });

  it('is what a store says it is, so a fake can stand in', () => {
    const sync = fakeSync();
    expect(syncOf(syncingStorage(sync))).toBe(sync);
  });
});

describe('where a save goes, as a save says', () => {
  it('is the account for a composite storage signed in, and this browser otherwise', () => {
    const local = new MemoryStorage('local');
    expect(saveDestination(new CompositeStorage(local, new MemoryStorage('github')))).toBe(
      'github',
    );
    expect(saveDestination(new CompositeStorage(local, null))).toBe('local');
    expect(saveDestination(new MemoryStorage())).toBe('local');
  });

  it("is where a storage's sync reaches, for a fake too", () => {
    expect(saveDestination(syncingStorage(fakeSync({ reachesRemote: true })))).toBe('github');
    expect(saveDestination(syncingStorage(fakeSync({ reachesRemote: false })))).toBe('local');
  });
});

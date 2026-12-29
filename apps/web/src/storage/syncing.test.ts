import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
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

  it("is nothing for a copy of a composite storage's own members, which is not one", () => {
    const composite = new CompositeStorage(new MemoryStorage('local'), null);
    expect(syncOf(Object.assign({}, composite))).toBeUndefined();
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

/**
 * From the working directory, as the other source-reading tests do: a jsdom module has an http
 * URL.
 */
const src = resolve(process.cwd(), 'src');

/** The app's source files, tests left out, relative to `src`. */
function sources(dir = src): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [relative(src, path)] : [];
  });
}

/** A source's code without its comments: prose that names a check is not one. */
const code = (path: string) =>
  readFileSync(join(src, path), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

/**
 * What a storage can do past storing is asked of its sync, which a fake can give: no code outside
 * the composite storage's own module asks whether a storage is one.
 */
describe('asking whether a storage syncs', () => {
  it("is asking for its sync, outside the composite storage's own module", () => {
    const read = sources();
    expect(read).toContain('layout-session/session.ts');
    expect(read).toContain('storage/use-storage.tsx');
    const asking = read.filter(
      (path) =>
        path !== 'storage/composite.ts' && /\binstanceof\s+CompositeStorage\b/.test(code(path)),
    );
    expect(asking).toEqual([]);
  });
});

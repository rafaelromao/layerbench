import { getPreset, type StorageAdapter } from '@layerbench/core';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { useGitHubSession } from '../auth/github-session.js';
import { IndexedDbAdapter } from '../storage/indexeddb.js';
import { StorageProvider } from '../storage/use-storage.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { type RuleSetState, useRuleSet } from './use-rule-set.js';

/** Every state the hook gave, render by render, for the reference it was asked about. */
function track(ref: string, adapter?: StorageAdapter) {
  const seen: { asked: string; state: RuleSetState }[] = [];
  const wrapper = ({ children }: { children: ReactNode }) => (
    <StorageProvider adapter={adapter}>{children}</StorageProvider>
  );
  const hook = renderHook(
    ({ asked }) => {
      const state = useRuleSet(asked);
      seen.push({ asked, state });
      return state;
    },
    { wrapper, initialProps: { asked: ref } },
  );
  return { ...hook, seen };
}

async function storageWith(...names: string[]): Promise<MemoryStorage> {
  const storage = new MemoryStorage();
  for (const name of names) {
    await storage.put('rulesets', name.toLowerCase(), { ...getPreset('cyanophage'), name });
  }
  return storage;
}

afterEach(() => useGitHubSession.setState({ status: 'unknown' }));

describe('the rule set a reference names', () => {
  it('is a preset at once', () => {
    const { result } = track('cyanophage', new MemoryStorage());
    expect(result.current).toMatchObject({ status: 'read', ref: 'cyanophage' });
    expect(result.current.status === 'read' && result.current.ruleSet.name).toMatch(/cyanophage/i);
  });

  it('is read from storage when saved, and called by its id until then', async () => {
    const { result } = track('custom:strict', await storageWith('Strict'));
    expect(result.current).toEqual({ ref: 'custom:strict', name: 'strict', status: 'reading' });
    await waitFor(() => expect(result.current.status).toBe('read'));
    expect(result.current.name).toBe('Strict');
  });

  it('is never the one asked for before, not even for a render', async () => {
    const { result, rerender, seen } = track('custom:strict', await storageWith('Strict', 'Loose'));
    await waitFor(() => expect(result.current.status).toBe('read'));

    rerender({ asked: 'custom:loose' });
    await waitFor(() => expect(result.current.name).toBe('Loose'));
    rerender({ asked: 'cyanophage' });
    const names: Record<string, string | undefined> = {
      'custom:strict': 'Strict',
      'custom:loose': 'Loose',
      cyanophage: getPreset('cyanophage').name,
    };
    for (const { asked, state } of seen) {
      expect(state.ref).toBe(asked);
      if (state.status === 'read') expect(state.ruleSet.name).toBe(names[asked]);
    }
  });

  it('says why a custom set will not open, and opens nothing in its place', async () => {
    const storage = await storageWith();
    await storage.put('rulesets', 'broken', { name: 'Broken' });

    const missing = track('custom:gone', storage);
    await waitFor(() => expect(missing.result.current.status).toBe('failed'));
    expect(missing.result.current).toMatchObject({
      name: 'gone',
      failure: { status: 'missing' },
      error: 'rule set gone is not saved here',
    });

    const broken = track('custom:broken', storage);
    await waitFor(() => expect(broken.result.current.status).toBe('failed'));
    expect(broken.result.current).toMatchObject({
      error: expect.stringMatching(/^rule set broken cannot be read: /),
    });
  });

  it('says a set that cannot be read will not open, rather than reading it for ever', async () => {
    // Read from its JSON and handed over as stored: putting it would stringify it, which recurses
    // on Node 22 and would give out before the read under test.
    const depth = 100_000;
    const nestedDoc = JSON.parse(
      `{"name":"Deep","rules":[{"id":"r","where":${'{"all":['.repeat(depth)}{"same_hand":true}${']}'.repeat(depth)}}]}`,
    );
    const storage = new MemoryStorage();
    storage.get = async () => ({ doc: nestedDoc, meta: { sha: 'abc' } });
    const deep = track('custom:deep', storage);
    await waitFor(() => expect(deep.result.current.status).toBe('failed'));
    expect(deep.result.current).toMatchObject({
      error: expect.stringMatching(/^rule set deep cannot be read: .*nested too deeply/),
    });

    // Nor one whose reading throws for any other reason.
    const odd = new MemoryStorage();
    const doc = Object.defineProperty({}, 'rules', {
      enumerable: true,
      get: () => {
        throw new Error('no rules here');
      },
    });
    odd.get = async () => ({ doc, meta: { sha: 'abc' } });
    const thrown = track('custom:odd', odd);
    await waitFor(() => expect(thrown.result.current.status).toBe('failed'));
    expect(thrown.result.current).toMatchObject({
      error: 'rule set odd cannot be read: no rules here',
    });
  });

  it('is not taken from the browser copy alone while sign-in is not known, as it may be behind', async () => {
    const id = `kept-${Date.now()}`;
    await new IndexedDbAdapter().put('rulesets', id, { ...getPreset('cyanophage'), name: 'Kept' });
    const { result } = track(`custom:${id}`);
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(result.current.status).toBe('reading');

    act(() => useGitHubSession.setState({ status: 'signed-out' }));
    await waitFor(() => expect(result.current.status).toBe('read'));
    expect(result.current.name).toBe('Kept');
  });

  it('is still being read while sign-in is not known, as it may be on GitHub', async () => {
    // No adapter of the test's own: the browser's copy, until it is known nobody is signed in.
    const { result } = track(`custom:gone-${Date.now()}`);
    await new IndexedDbAdapter().list('rulesets');
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(result.current.status).toBe('reading');

    act(() => useGitHubSession.setState({ status: 'signed-out' }));
    await waitFor(() => expect(result.current.status).toBe('failed'));
  });

  it('is the same set when read again from storage swapped in on sign-in', async () => {
    let adapter: StorageAdapter = await storageWith('Strict');
    const wrapper = ({ children }: { children: ReactNode }) => (
      <StorageProvider adapter={adapter}>{children}</StorageProvider>
    );
    const { result, rerender } = renderHook(() => useRuleSet('custom:strict'), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('read'));
    const first = result.current.status === 'read' ? result.current.ruleSet : null;

    let read = 0;
    const swapped = await storageWith('Strict');
    const get = swapped.get.bind(swapped);
    swapped.get = async (c, id) => {
      read++;
      return get(c, id);
    };
    adapter = swapped;
    rerender();
    await waitFor(() => expect(read).toBe(1));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(result.current.status === 'read' && result.current.ruleSet).toBe(first);
  });

  it('says which rules it gave ids of their own, until they are saved with them', async () => {
    const rules = [{ id: 'custom_1' }, { id: 'custom_1' }];
    let adapter: StorageAdapter = new MemoryStorage();
    await adapter.put('rulesets', 'twice', { name: 'Twice', rules });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <StorageProvider adapter={adapter}>{children}</StorageProvider>
    );
    const { result, rerender } = renderHook(() => useRuleSet('custom:twice'), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('read'));
    const first = result.current.status === 'read' ? result.current : null;
    expect(first?.ruleSet.rules.map((r) => r.id)).toEqual(['custom_1', 'custom_2']);
    expect(first?.renumbered).toEqual([{ from: 'custom_1', to: 'custom_2' }]);

    // The same set, saved since with the ids it was given: nothing to analyze again, nor to tell.
    const swapped = new MemoryStorage();
    await swapped.put('rulesets', 'twice', {
      name: 'Twice',
      rules: [{ id: 'custom_1' }, { id: 'custom_2' }],
    });
    adapter = swapped;
    rerender();
    expect(result.current.status).toBe('reading');
    await waitFor(() => expect(result.current.status).toBe('read'));
    expect(result.current.status === 'read' && result.current.ruleSet).toBe(first?.ruleSet);
    expect(result.current).not.toHaveProperty('renumbered');
  });

  it('is still being read when storage changes, until the storage now in use answers', async () => {
    let adapter: StorageAdapter = await storageWith('Strict');
    const wrapper = ({ children }: { children: ReactNode }) => (
      <StorageProvider adapter={adapter}>{children}</StorageProvider>
    );
    const { result, rerender } = renderHook(() => useRuleSet('custom:strict'), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('read'));

    // Gists reached since hold another set under the same id, and answer late.
    const gists = new MemoryStorage('gists');
    await gists.put('rulesets', 'strict', { ...getPreset('cyanophage'), name: 'Gist strict' });
    const get = gists.get.bind(gists);
    let answer = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    gists.get = async (c, id) => {
      await held;
      return get(c, id);
    };
    adapter = gists;
    rerender();
    expect(result.current.status).toBe('reading');

    answer();
    await waitFor(() => expect(result.current.name).toBe('Gist strict'));
  });
});

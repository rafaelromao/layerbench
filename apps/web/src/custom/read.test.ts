import { bundledLayout, getPreset, toCanonicalJson } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../test/memory-storage.js';
import { customError, readCustom } from './read.js';

const qwerty = bundledLayout('qwerty');
if (!qwerty) throw new Error('qwerty is bundled');

describe('reading a custom document', () => {
  it('reads each collection as what it holds', async () => {
    const storage = new MemoryStorage();
    await storage.put('layouts', 'mine', toCanonicalJson({ ...qwerty, name: 'Mine' }));
    await storage.put('rulesets', 'strict', { ...getPreset('cyanophage'), name: 'Strict' });
    await storage.put('corpora', 'notes', { name: 'Notes', sample: 'the fox' });

    const layout = await readCustom(storage, 'layouts', 'mine');
    expect(layout.status === 'read' && layout.doc.name).toBe('Mine');
    const ruleSet = await readCustom(storage, 'rulesets', 'strict');
    expect(ruleSet.status === 'read' && ruleSet.doc.rules.length).toBeGreaterThan(0);
    const text = await readCustom(storage, 'corpora', 'notes');
    // With the version that was read, which an edit of it is made on.
    expect(text).toEqual({
      status: 'read',
      doc: { name: 'Notes', sample: 'the fox' },
      sha: (await storage.get('corpora', 'notes'))?.meta.sha,
    });
  });

  it('says a document storage does not hold is missing', async () => {
    expect(await readCustom(new MemoryStorage(), 'rulesets', 'gone')).toEqual({
      status: 'missing',
    });
  });

  it('says a document is unreadable when storage fails, or it is not one of its collection', async () => {
    const storage = new MemoryStorage();
    await storage.put('rulesets', 'broken', { name: 'Broken' });
    expect(await readCustom(storage, 'rulesets', 'broken')).toMatchObject({ status: 'unreadable' });

    storage.get = async () => {
      throw new Error('offline');
    };
    // Storage that failed, not the document: said apart, so it is not told as broken.
    expect(await readCustom(storage, 'layouts', 'mine')).toEqual({
      status: 'unreadable',
      why: 'offline',
      unreachable: true,
    });
  });

  it('tells two rules saved with one id apart, says so, and leaves what is saved alone', async () => {
    const storage = new MemoryStorage();
    const rules = [{ id: 'custom_1' }, { id: 'custom_1' }];
    await storage.put('rulesets', 'twice', { name: 'Twice', rules });
    await storage.put('rulesets', 'steep', {
      name: 'Steep',
      rules: [...rules, { id: 'r', bands: { bounds: [2, 1] } }],
    });
    const saved = await storage.get('rulesets', 'twice');

    const twice = await readCustom(storage, 'rulesets', 'twice');
    const renumbered = [{ from: 'custom_1', to: 'custom_2' }];
    expect(twice).toEqual({
      status: 'read',
      doc: { name: 'Twice', globals: {}, rules: [{ id: 'custom_1' }, { id: 'custom_2' }] },
      sha: saved?.meta.sha,
      renumbered,
    });
    expect(await readCustom(storage, 'rulesets', 'twice')).toEqual(twice);
    expect(await storage.get('rulesets', 'twice')).toEqual(saved);

    // One with something left to fix says both.
    const steep = await readCustom(storage, 'rulesets', 'steep');
    expect(steep).toMatchObject({ status: 'faulty', renumbered });
    expect(steep.status === 'faulty' && steep.written.rules.map((r) => r.id)).toEqual([
      'custom_1',
      'custom_2',
      'r',
    ]);
    expect(steep.status === 'faulty' && steep.why).not.toContain('already');
  });

  it('reads a rule set refused for what it says as one to fix, as it was written', async () => {
    const sets: Record<string, { rules: object[] }> = {
      bounds: { rules: [{ id: 'r', bands: { bounds: [2, 1] } }] },
      labels: { rules: [{ id: 'r', bands: { bounds: [1, 2], labels: ['a'] } }] },
      stat: { rules: [{ id: 'r', source: 'stat', stat: 'nope' }] },
      // Of an id a number is read by; two of any other are told apart.
      ids: { rules: [{ id: 'sfb' }, { id: 'sfb' }] },
      // One the engine would throw on, which #352 refused whole.
      skip: { rules: [{ id: 'r', ngram: { n: 2, skip: 4 } }] },
    };
    const where = {
      bounds: 'rules[0].bands.bounds[1]',
      labels: 'rules[0].bands.labels',
      stat: 'rules[0].stat',
      ids: 'rules[1].id',
      skip: 'rules[0].ngram.skip',
    };
    const storage = new MemoryStorage();
    for (const [id, set] of Object.entries(sets)) {
      await storage.put('rulesets', id, { name: id, ...set });
      expect(await readCustom(storage, 'rulesets', id), id).toEqual({
        status: 'faulty',
        written: { name: id, globals: {}, ...set },
        why: expect.stringContaining(`→ at ${where[id as keyof typeof where]}`),
        sha: (await storage.get('rulesets', id))?.meta.sha,
      });
    }
    // A shape that is wrong is not one to fix here: it cannot be read.
    await storage.put('rulesets', 'odd', {
      rules: [{ id: 3 }, { id: 'r', bands: { bounds: [2, 1] } }],
    });
    expect(await readCustom(storage, 'rulesets', 'odd')).toMatchObject({ status: 'unreadable' });
  });

  it('says a rule set nested too deeply is unreadable, rather than failing', async () => {
    // Read from its JSON and handed over as stored: putting it would stringify it, which recurses
    // on Node 22 and would give out before the read under test.
    const depth = 100_000;
    const doc = JSON.parse(
      `{"name":"Deep","rules":[{"id":"r","where":${'{"all":['.repeat(depth)}{"same_hand":true}${']}'.repeat(depth)}}]}`,
    );
    const storage = new MemoryStorage();
    storage.get = async () => ({ doc, meta: { sha: 'abc' } });
    expect(await readCustom(storage, 'rulesets', 'deep')).toEqual({
      status: 'unreadable',
      why: expect.stringContaining('nested too deeply'),
    });
  });

  it('says a document is unreadable when reading it throws, for any reason', async () => {
    const storage = new MemoryStorage();
    // What no parse can read: a value whose reading throws.
    const doc = Object.defineProperty({}, 'rules', {
      enumerable: true,
      get: () => {
        throw new Error('no rules here');
      },
    });
    storage.get = async () => ({ doc, meta: { sha: 'abc' } });
    expect(await readCustom(storage, 'rulesets', 'odd')).toEqual({
      status: 'unreadable',
      why: 'no rules here',
    });
  });

  it('tells why in the same words for every collection', () => {
    expect(customError('layouts', 'mine', { status: 'missing' })).toBe(
      'layout mine is not saved here',
    );
    expect(customError('rulesets', 'mine', { status: 'missing' })).toBe(
      'rule set mine is not saved here',
    );
    expect(customError('corpora', 'notes', { status: 'unreadable', why: 'offline' })).toBe(
      'text notes cannot be read: offline',
    );
    expect(
      customError('rulesets', 'mine', {
        status: 'faulty',
        written: getPreset('layouts_doc'),
        why: 'bounds go up',
      }),
    ).toBe('rule set mine needs fixing in Rules before it is used: bounds go up');
  });
});

import {
  type CompiledLayout,
  compileLayout,
  GEOMETRY_PRESET_IDS,
  getGeometryPreset,
  homeRowLetters,
  type IndexEntry,
  LANGUAGE_PROFILES,
  LAYOUT_CATEGORIES,
  type Layout,
  producibleSymbols,
} from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { qwertyAsWritten, withoutLetter } from '../../test/qwerty.js';
import {
  boardChoices,
  bundledSources,
  type CustomDocs,
  categoryChoices,
  communitySources,
  compileCustom,
  type Listed,
  lackingOf,
  languageChoices,
  leftOutOf,
  listKey,
  listLayouts,
  noLanguageTicked,
  poolOf,
  rankedLayouts,
  readFailure,
  shownOf,
  summaryEntriesOf,
  withVariants,
} from './listing.js';

/** A small layout of the test's own: Qwerty's letters, under the name given. */
const own = (name: string, extra: Partial<Layout> = {}): Layout => ({
  ...qwertyAsWritten(),
  name,
  ...extra,
});
/** A layout that parses but will not compile: its board is none the app has. */
const broken = (name: string, extra: Partial<Layout> = {}): Layout =>
  own(name, { geometry: { preset: 'no-such-board' }, ...extra });
/** Why `broken` will not compile, as the compiler says it. */
const brokenWhy = (() => {
  try {
    compileLayout(broken('Broken'));
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error('a layout on no board compiled');
})();

/** A custom layout's entry in the index, as storage lists it. */
const entry = (id: string, extra: Partial<IndexEntry> = {}): IndexEntry => ({
  id,
  name: `Custom ${id}`,
  updatedAt: '2026-12-01T10:00:00.000Z',
  ...extra,
});

/**
 * The custom layouts as the view has them: their entries, the documents read, compiled, and why any
 * would not open.
 */
function customDocs(
  entries: IndexEntry[],
  layouts: Map<string, Layout> = new Map(),
  unreadable: Map<string, string> = new Map(),
): CustomDocs {
  const { compiled, failed } = compileCustom(layouts);
  return { entries, layouts, unreadable, compiled, uncompiled: failed };
}
const NO_CUSTOM = customDocs([]);

/** A listed layout as the filters read it: a bundled one, English, standard, on 3x5+2. */
const item = (key: string, extra: Partial<Listed> = {}): Listed => ({
  key,
  name: key,
  custom: false,
  community: false,
  id: key,
  ref: key,
  layout: undefined,
  compiled: undefined,
  meta: '',
  board: '3x5+2',
  category: 'standard',
  languages: ['en'],
  homeRow: undefined,
  ...extra,
});
const NOTHING_HIDDEN = { bundled: false, custom: false, community: false };
const NO_FILTER = { boards: [], categories: [], languages: [], name: '' };
const EVERY_LANGUAGE = Object.keys(LANGUAGE_PROFILES);

/**
 * The Library's list, worked out with no page: what it lists, how, what the filters count and what
 * they leave out. Layouts are the test's own, never a bundled layout's keys, which a change may move.
 */

describe('the key a listed layout is scored under', () => {
  it('names where the layout comes from, then its id, as the remembered rankings have it', () => {
    expect(listKey('bundled', 'qwerty')).toBe('b:qwerty');
    expect(listKey('community', 'qwerty')).toBe('m:qwerty');
    expect(listKey('custom', 'qwerty')).toBe('c:qwerty');
    expect(listKey('variant', 'qwerty')).toBe('v:qwerty');
  });
});

describe('the layouts the list starts from', () => {
  it('keeps each bundled layout under its id, or its name where it has none, compiled', () => {
    const { id: _id, ...unnamedLayout } = own('No id');
    const [named, unnamed] = bundledSources([own('Mine', { id: 'mine' }), unnamedLayout]);
    expect(named.id).toBe('mine');
    expect(unnamed.id).toBe('No id');
    expect(named.compiled.layout.name).toBe('Mine');
  });

  it('leaves out a community layout that will not compile, and keeps the others in order', () => {
    const sources = communitySources([
      own('First', { id: 'first' }),
      broken('Broken', { id: 'broken' }),
      own('Last', { id: 'last' }),
    ]);
    expect(sources.map((s) => s.id)).toEqual(['first', 'last']);
  });

  it('compiles each custom layout read, and says why one will not compile', () => {
    const { compiled, failed } = compileCustom(
      new Map([
        ['good', own('Good')],
        ['bad', broken('Bad')],
      ]),
    );
    expect([...compiled.keys()]).toEqual(['good']);
    expect([...failed]).toEqual([['bad', `It cannot be read: ${brokenWhy}`]]);
  });

  it('says why a custom document would not open: not loaded, or not readable', () => {
    expect(readFailure({ why: 'offline', unreachable: true })).toBe(
      'It could not be loaded: offline',
    );
    expect(readFailure({ why: 'not a layout' })).toBe('It cannot be read: not a layout');
  });
});

describe('the layouts as they are ranked', () => {
  it('keys what `typed` gives for each layout, typing each once', () => {
    const [bundled] = bundledSources([own('Mine', { id: 'same' })]);
    const [community] = communitySources([own('Theirs', { id: 'same' })]);
    const custom = compileCustom(new Map([['same', own('Custom')]])).compiled;
    const typedFrom = new Map<CompiledLayout, CompiledLayout>();
    const typed = (compiled: CompiledLayout) => {
      expect(typedFrom.has(compiled)).toBe(false);
      const fresh = { ...compiled };
      typedFrom.set(compiled, fresh);
      return fresh;
    };

    const ranked = rankedLayouts([bundled], [community], custom, typed);

    expect([...ranked.keys()]).toEqual(['b:same', 'm:same', 'c:same']);
    expect(ranked.get('b:same')).toBe(typedFrom.get(bundled.compiled));
    expect(ranked.get('m:same')).toBe(typedFrom.get(community.compiled));
    expect(ranked.get('c:same')).toBe(typedFrom.get(custom.get('same') as CompiledLayout));
    expect(typedFrom.size).toBe(3);
  });
});

describe('the layouts listed', () => {
  it('lists the bundled, then the community, then the custom layouts', () => {
    const listed = listLayouts(
      bundledSources([own('One', { id: 'one' })]),
      communitySources([own('Two', { id: 'two' })]),
      customDocs([entry('three')], new Map([['three', own('Three')]])),
    );
    expect(listed.map((item) => item.key)).toEqual(['b:one', 'm:two', 'c:three']);
  });

  it('lists a bundled and a community layout alike but for its key, its flag and its link', () => {
    const layout = own('Mine', { id: 'mine', author: 'Ann' });
    const [bundled] = listLayouts(bundledSources([layout]), [], NO_CUSTOM);
    const [community] = listLayouts([], communitySources([layout]), NO_CUSTOM);

    expect(bundled).toMatchObject({
      key: 'b:mine',
      name: 'Mine',
      custom: false,
      community: false,
      id: 'mine',
      ref: 'mine',
      layout,
      board: '3x5+2',
      category: 'standard',
      languages: ['en'],
    });
    expect(bundled.homeRow).toBe(homeRowLetters(bundled.compiled as CompiledLayout));
    expect(bundled.homeRow).not.toBe('');
    expect(community).toEqual({
      ...bundled,
      key: 'm:mine',
      community: true,
      ref: 'community:mine',
      compiled: community.compiled,
    });
  });

  it('lists a custom layout by its entry: its name, and a link to it as custom', () => {
    const [item] = listLayouts(
      [],
      [],
      customDocs([entry('abc', { name: 'Kept' })], new Map([['abc', own('Read')]])),
    );
    expect(item).toMatchObject({
      key: 'c:abc',
      name: 'Kept',
      custom: true,
      community: false,
      id: 'abc',
      ref: 'custom:abc',
      category: 'standard',
      languages: ['en'],
    });
    expect(item.compiled?.layout.name).toBe('Read');
    expect(item.homeRow).toBe(homeRowLetters(item.compiled as CompiledLayout));
  });

  describe('the line under a name', () => {
    it('gives a bundled or community layout its author, board and layers', () => {
      const [withAuthor, without] = listLayouts(
        bundledSources([own('A', { id: 'a', author: 'Ann' }), own('B', { id: 'b' })]),
        [],
        NO_CUSTOM,
      );
      expect(withAuthor.meta).toBe('Ann · 3x5+2 · 1 layer');
      expect(without.meta).toBe('3x5+2 · 1 layer');
    });

    it('gives a custom layout its entry’s author, board and layers, and the day it was saved', () => {
      const [full, bare, dated] = listLayouts(
        [],
        [],
        customDocs([
          entry('full', { author: 'Ann', geometry: '3x5+3', layers: 2 }),
          entry('bare', { layers: 0, updatedAt: '' }),
          entry('dated', { layers: 1 }),
        ]),
      );
      expect(full.meta).toBe('Ann · 3x5+3 · 2 layers · updated 2026-12-01');
      expect(bare.meta).toBe('');
      expect(dated.meta).toBe('1 layer · updated 2026-12-01');
    });
  });

  describe('the board a layout is filed under', () => {
    it('is the preset it is on, or Other boards for a board the app does not know', () => {
      const [known, unknown] = listLayouts(
        bundledSources([own('Known', { id: 'known', geometry: { preset: '3x5+3' } })]),
        [],
        customDocs([entry('unknown')], new Map([['unknown', broken('Unknown')]])),
      );
      expect(known.board).toBe('3x5+3');
      expect(unknown.board).toBe('custom');
    });

    it('is a custom entry’s, over its document’s, even one the app does not know', () => {
      const [named, unnamed, unknown] = listLayouts(
        [],
        [],
        customDocs(
          [
            entry('named', { geometry: '3x5+3' }),
            entry('unnamed'),
            entry('unknown', { geometry: 'no-such-board' }),
          ],
          new Map([
            ['named', own('Named')],
            ['unnamed', own('Unnamed', { geometry: { preset: '3x5+3' } })],
            ['unknown', own('Unknown')],
          ]),
        ),
      );
      expect(named.board).toBe('3x5+3');
      expect(unnamed.board).toBe('3x5+3');
      expect(unknown.board).toBe('custom');
    });
  });

  describe('a custom layout that cannot be shown whole', () => {
    it('is listed by its entry alone while it is being read', () => {
      const [item] = listLayouts([], [], customDocs([entry('later', { geometry: '3x5+3' })]));
      expect(item).toMatchObject({ key: 'c:later', name: 'Custom later', board: '3x5+3' });
      expect(item.layout).toBeUndefined();
      expect(item.compiled).toBeUndefined();
      expect(item.unreadable).toBeUndefined();
      expect(item.category).toBeUndefined();
      expect(item.languages).toBeUndefined();
      expect(item.homeRow).toBeUndefined();
    });

    it('says why one would not open', () => {
      const [item] = listLayouts(
        [],
        [],
        customDocs([entry('gone')], new Map(), new Map([['gone', 'It could not be loaded: x']])),
      );
      expect(item.unreadable).toBe('It could not be loaded: x');
      expect(item.layout).toBeUndefined();
    });

    it('lists one that will not compile with its languages, in no category, saying why', () => {
      const layout = broken('Broken', { languages: ['pt'] });
      const [item] = listLayouts([], [], customDocs([entry('bad')], new Map([['bad', layout]])));
      expect(item.layout).toBe(layout);
      expect(item.languages).toEqual(['pt']);
      expect(item.unreadable).toBe(`It cannot be read: ${brokenWhy}`);
      expect(item.compiled).toBeUndefined();
      expect(item.category).toBeUndefined();
      expect(item.homeRow).toBeUndefined();
    });

    it('says why its read failed rather than why it would not compile, given both', () => {
      // The view never has both, as it sets the documents read and the reasons together.
      const docs = customDocs(
        [entry('both')],
        new Map([['both', broken('Both')]]),
        new Map([['both', 'It cannot be read: first']]),
      );
      expect(listLayouts([], [], docs)[0].unreadable).toBe('It cannot be read: first');
    });
  });

  describe('the languages the filter counts a layout for', () => {
    const languagesOf = (languages?: string[]) =>
      listLayouts(bundledSources([own('L', { id: 'l', languages })]), [], NO_CUSTOM)[0].languages;

    it('are English for a layout that names none', () => {
      expect(languagesOf(undefined)).toEqual(['en']);
      expect(languagesOf([])).toEqual(['en']);
    });

    it('are English for one that names only languages without a box, and leave those out otherwise', () => {
      expect(languagesOf(['xx'])).toEqual(['en']);
      expect(languagesOf(['xx', 'pt'])).toEqual(['pt']);
    });

    it('go by a box’s tag, each once', () => {
      expect(languagesOf(['pt-BR', 'pt'])).toEqual(['pt']);
      expect(languagesOf(['es', 'en'])).toEqual(['es', 'en']);
    });
  });
});

describe('the layouts the sources chosen leave', () => {
  const bundled = item('bundled');
  const custom = item('custom', { custom: true });
  const community = item('community', { community: true });
  const all = [bundled, custom, community];

  it('leaves out each source switched off, and only it', () => {
    expect(poolOf(all, NOTHING_HIDDEN)).toEqual(all);
    expect(poolOf(all, { ...NOTHING_HIDDEN, bundled: true })).toEqual([custom, community]);
    expect(poolOf(all, { ...NOTHING_HIDDEN, custom: true })).toEqual([bundled, community]);
    expect(poolOf(all, { ...NOTHING_HIDDEN, community: true })).toEqual([bundled, custom]);
    expect(poolOf(all, { bundled: true, custom: true, community: true })).toEqual([]);
  });
});

describe('what each filter counts', () => {
  it('counts every board, none left out for having no layout, and Other boards last', () => {
    const pool = [
      item('a', { board: '3x5+3' }),
      item('b', { board: '3x5+3' }),
      item('c', { board: 'custom' }),
    ];
    const boards = boardChoices(pool);

    expect(boards.map((b) => b.id)).toEqual([...GEOMETRY_PRESET_IDS, 'custom']);
    const count = (id: string) => boards.find((b) => b.id === id)?.count;
    expect(count('3x5+3')).toBe(2);
    expect(count('custom')).toBe(1);
    expect(count('3x5+2')).toBe(0);
    expect(boards.reduce((sum, b) => sum + b.count, 0)).toBe(3);
  });

  it('names each board as its preset does, without the split columnar every one of them is', () => {
    const boards = boardChoices([]);
    // The prefix is there to drop: some preset is named with it.
    expect(
      GEOMETRY_PRESET_IDS.some((id) => getGeometryPreset(id).name.startsWith('Split columnar ')),
    ).toBe(true);
    for (const { id, label } of boards.slice(0, -1)) {
      expect(label).toBe(getGeometryPreset(id).name.replace(/^Split columnar /, ''));
      expect(label).not.toMatch(/^Split columnar/);
    }
    expect(boards.at(-1)?.label).toBe('Other boards');
  });

  it('counts every category, one with no layout included', () => {
    const categories = categoryChoices([
      item('a', { category: 'special' }),
      item('b', { category: 'special' }),
      item('c', { category: undefined }),
    ]);
    expect(categories).toEqual(
      LAYOUT_CATEGORIES.map((id) => ({ id, count: id === 'special' ? 2 : 0 })),
    );
  });

  it('counts a layout under each language it is for, and one not read yet under none', () => {
    const languages = languageChoices([
      item('both', { languages: ['en', 'pt'] }),
      item('english', { languages: ['en'] }),
      item('unread', { languages: undefined }),
    ]);
    expect(languages).toEqual(
      Object.keys(LANGUAGE_PROFILES).map((tag) => ({
        tag,
        count: tag === 'en' ? 2 : tag === 'pt' ? 1 : 0,
      })),
    );
  });
});

describe('the layouts the filters list', () => {
  const keysOf = (items: Listed[]) => items.map((i) => i.key);

  it('lists every layout of the pool when nothing is hidden', () => {
    const pool = [item('a'), item('b', { languages: undefined, category: undefined })];
    expect(shownOf(pool, NO_FILTER)).toEqual(pool);
  });

  it('leaves out a layout on a board, in a category or for a language hidden', () => {
    const pool = [
      item('kept'),
      item('board', { board: '3x5+3' }),
      item('category', { category: 'special' }),
      item('language', { languages: ['pt'] }),
    ];
    expect(keysOf(shownOf(pool, { ...NO_FILTER, boards: ['3x5+3'] }))).toEqual([
      'kept',
      'category',
      'language',
    ]);
    expect(keysOf(shownOf(pool, { ...NO_FILTER, categories: ['special'] }))).toEqual([
      'kept',
      'board',
      'language',
    ]);
    expect(keysOf(shownOf(pool, { ...NO_FILTER, languages: ['pt'] }))).toEqual([
      'kept',
      'board',
      'category',
    ]);
  });

  it('lists a layout with no category yet whatever categories are hidden', () => {
    const pool = [item('none', { category: undefined }), item('standard')];
    const hidden = { ...NO_FILTER, categories: [...LAYOUT_CATEGORIES] };
    expect(keysOf(shownOf(pool, hidden))).toEqual(['none']);
  });

  it('lists nothing with no language ticked, not even a layout whose languages are unknown', () => {
    const pool = [item('unknown', { languages: undefined }), item('english')];
    expect(noLanguageTicked(EVERY_LANGUAGE)).toBe(true);
    expect(shownOf(pool, { ...NO_FILTER, languages: EVERY_LANGUAGE })).toEqual([]);
  });

  it('lists a layout whose languages are unknown, and one for any language ticked, while one is', () => {
    const pool = [
      item('unknown', { languages: undefined }),
      item('english'),
      item('both', { languages: ['en', 'pt'] }),
    ];
    const allButPortuguese = EVERY_LANGUAGE.filter((tag) => tag !== 'pt');
    expect(noLanguageTicked(allButPortuguese)).toBe(false);
    expect(keysOf(shownOf(pool, { ...NO_FILTER, languages: allButPortuguese }))).toEqual([
      'unknown',
      'both',
    ]);
  });
});

describe('the name the layouts listed have', () => {
  const found = (pool: Listed[], name: string) =>
    shownOf(pool, { ...NO_FILTER, name }).map((i) => i.name);
  const pool = [
    item('a', { name: 'Magic Romak' }),
    item('b', { name: 'Colemak-DH' }),
    item('c', { name: 'Âncora' }),
  ];

  it('is any that has the part asked for, in any place and whatever its capitals and accents', () => {
    expect(found(pool, 'mak')).toEqual(['Magic Romak', 'Colemak-DH']);
    expect(found(pool, 'MAGIC r')).toEqual(['Magic Romak']);
    expect(found(pool, 'anc')).toEqual(['Âncora']);
    expect(found(pool, 'â')).toHaveLength(3);
    expect(found(pool, 'qwerty')).toEqual([]);
  });

  it('is every one for nothing asked, or spaces', () => {
    expect(found(pool, '')).toHaveLength(3);
    expect(found(pool, '  ')).toHaveLength(3);
    expect(found(pool, ' mak ')).toHaveLength(2);
  });

  it('is a layout’s by a variant’s name too, and by its own while a variant is ranked', () => {
    const base = item('d', { name: 'Qwerty', variants: [{ ...entry('v1'), name: 'Angle mod' }] });
    expect(found([base], 'angle')).toEqual(['Qwerty']);
    const ranked = item('v:v1', { name: 'Angle mod', base, variants: base.variants });
    expect(found([ranked], 'qwer')).toEqual(['Angle mod']);
  });
});

describe('why fewer layouts are listed than there are', () => {
  it('says each reason, the sources first, in the order the line reads them', () => {
    const listed = [
      item('bundled'),
      item('custom', { custom: true }),
      item('community', { community: true }),
    ];
    // The pool is given as it is: what the filters read, whatever the sources left in it.
    const pool = [
      item('special', { category: 'special' }),
      item('portuguese', { languages: ['pt'] }),
      item('wider', { board: '3x5+3' }),
    ];
    const hidden = { boards: ['3x5+3'], categories: ['special'], languages: ['pt'], name: ' Mag ' };
    expect(
      leftOutOf(listed, pool, { bundled: true, custom: true, community: true }, hidden),
    ).toEqual([
      'without the bundled ones',
      'without the custom ones',
      'without the community ones',
      'named “Mag”',
      'in the categories chosen',
      'in the languages chosen',
      'on the boards chosen',
    ]);
  });

  it('reads the filters from what the sources leave, so a layout left out by its source counts once', () => {
    const listed = [
      item('hidden', { category: 'special', languages: ['pt'], board: '3x5+3' }),
      item('custom', { custom: true }),
    ];
    const hide = { ...NOTHING_HIDDEN, bundled: true };
    const hidden = { boards: ['3x5+3'], categories: ['special'], languages: ['pt'], name: 'cust' };
    expect(leftOutOf(listed, poolOf(listed, hide), hide, hidden)).toEqual([
      'without the bundled ones',
    ]);
  });

  it('says nothing of a source switched off that the list has no layout from', () => {
    const says = (listed: Listed[], hide: typeof NOTHING_HIDDEN) =>
      leftOutOf(listed, poolOf(listed, hide), hide, NO_FILTER);
    const custom = item('custom', { custom: true });
    expect(says([custom], { bundled: true, custom: false, community: true })).toEqual([]);
    expect(says([item('bundled')], { ...NOTHING_HIDDEN, custom: true })).toEqual([]);
  });

  it('says nothing when nothing is left out', () => {
    const listed = [item('bundled'), item('community', { community: true })];
    expect(leftOutOf(listed, listed, NOTHING_HIDDEN, NO_FILTER)).toEqual([]);
  });
});

describe('what is sent to be scored', () => {
  it('is each layout listed, in order, under its key', () => {
    const bundled = own('One', { id: 'one' });
    const community = own('Two', { id: 'two' });
    const custom = own('Three');
    const listed = listLayouts(
      bundledSources([bundled]),
      communitySources([community]),
      customDocs([entry('three')], new Map([['three', custom]])),
    );
    expect(summaryEntriesOf(listed)).toEqual([
      { key: 'b:one', layout: bundled },
      { key: 'm:two', layout: community },
      { key: 'c:three', layout: custom },
    ]);
    expect(summaryEntriesOf(listed.slice(1))).toEqual([
      { key: 'm:two', layout: community },
      { key: 'c:three', layout: custom },
    ]);
  });

  it('sends a custom layout not read yet as nothing, and one that will not compile as it is', () => {
    const layout = broken('Broken');
    const listed = listLayouts(
      [],
      [],
      customDocs([entry('later'), entry('bad')], new Map([['bad', layout]])),
    );
    // Sent, each fails and shows as unscored rather than being left off the list.
    expect(summaryEntriesOf(listed)).toEqual([
      { key: 'c:later', layout: null },
      { key: 'c:bad', layout },
    ]);
  });
});

describe('a language a layout cannot write', () => {
  /** Qwerty's letters, for the languages given: it types no accent, so every one but English fails. */
  const lackingFor = (
    corpusLanguage: string | undefined,
    languages?: string[],
    untyped: string[] = [],
  ) => {
    const mine = compileLayout(own('Mine', { languages }));
    return lackingOf(
      new Map([['b:mine', mine]]),
      new Map([['b:mine', producibleSymbols(mine)]]),
      corpusLanguage,
      () => untyped,
    ).get('b:mine');
  };

  it('is none for a layout that types every letter the text and its own languages need', () => {
    expect(lackingFor('en')).toBeUndefined();
    expect(lackingFor('en', ['en'])).toBeUndefined();
  });

  it('is the text’s language first, its letters said, and that it is the text’s', () => {
    const lacking = lackingFor('pt', ['es']);
    expect(lacking).toMatchObject({ languages: ['Português'], fromText: true, rated: true });
    expect(lacking?.letters).toContain('ç');
    expect(lacking?.letters).not.toContain('ñ');
  });

  it('is each of a mixed text’s languages that it cannot write, a letter of two said once', () => {
    expect(lackingFor('en+pt')).toEqual(lackingFor('pt'));
    const both = lackingFor('pt+es');
    expect(both).toMatchObject({ languages: ['Português', 'Español'], fromText: true });
    expect(both?.letters).toEqual([...(lackingFor('pt')?.letters ?? []), 'ñ', 'ü']);
  });

  it('is none for what its score left out that it types, or that no language needs', () => {
    expect(lackingFor('en', undefined, ['T', 'ı', 'q'])).toBeUndefined();
    expect(lackingFor(undefined, undefined, ['ñ', 'T'])).toBeUndefined();
  });

  it('is then a language it says it is for, not the text’s, and only the first that fails', () => {
    expect(lackingFor('en', ['pt'])).toMatchObject({ languages: ['Português'], fromText: false });
    expect(lackingFor(undefined, ['es', 'pt'])).toMatchObject({
      languages: ['Español'],
      fromText: false,
      rated: true,
    });
  });

  it('has the letters of a to z it lacks first, without which it is not rated', () => {
    const less = compileLayout(withoutLetter(own('Mine', { languages: ['es'] }), 'f'));
    const types = producibleSymbols(less);
    expect(types.has('f')).toBe(false);
    const lacking = (language: string | undefined, untyped: string[] = []) =>
      lackingOf(new Map([['b:mine', less]]), new Map([['b:mine', types]]), language, () => untyped);
    // Not with the ñ of the Spanish it says it is for: no word of the text was skipped for it.
    const f = { letters: ['f'], languages: [], rated: false, fromText: true };
    expect(lacking('en').get('b:mine')).toEqual(f);
    // With those of the text's language, as the share skipped is of them all.
    expect(lacking('pt').get('b:mine')).toEqual({
      ...f,
      letters: ['f', ...(lackingFor('pt')?.letters ?? [])],
      languages: ['Português'],
    });
    // A text of no known language needs it once the score says it has it.
    expect(lacking(undefined, ['f']).get('b:mine')).toEqual(f);
    expect(lacking(undefined).get('b:mine')).toMatchObject({ languages: ['Español'], rated: true });
  });
});

describe('a layout with variants', () => {
  const listed = [
    item('b:one', { ref: 'one' }),
    item('c:two', { ref: 'custom:two', custom: true }),
  ];
  const of = new Map([['custom:two', [entry('v1'), entry('v2', { geometry: '3x6+3' })]]]);
  /** The list with the variants `ranked`, whose documents are `layouts`. */
  const ranking = (ranked: string[], layouts = new Map<string, Layout>()) => {
    const { entries: _none, ...docs } = customDocs([], layouts);
    return withVariants(listed, { of, ranked, ...docs });
  };

  it('knows its variants, and is itself until one is ranked', () => {
    const [one, two] = ranking([]);
    expect(one).toEqual(listed[0]);
    expect(two).toMatchObject({ key: 'c:two', name: 'c:two', ref: 'custom:two' });
    expect(two.variants?.map((v) => v.id)).toEqual(['v1', 'v2']);
    expect(two.base).toBeUndefined();
  });

  it('is shown, scored and opened as the one ranked, and is still that layout', () => {
    const wide = own('Wide', { geometry: { preset: '3x6+3' }, languages: ['es'] });
    const list = ranking(['v2'], new Map([['v2', wide]]));
    expect(list).toHaveLength(2);
    expect(list[1]).toMatchObject({
      key: 'v:v2',
      name: 'Custom v2',
      ref: 'variant:v2',
      board: '3x6+3',
      languages: ['es'],
      layout: wide,
      custom: true,
      community: false,
      id: listed[1].id,
      base: { key: 'c:two', ref: 'custom:two' },
    });
    expect(summaryEntriesOf(list).map((e) => e.key)).toEqual(['b:one', 'v:v2']);
  });

  it('goes back to itself where the variant ranked is not among its own', () => {
    expect(ranking(['gone']).map((l) => l.key)).toEqual(['b:one', 'c:two']);
  });
});

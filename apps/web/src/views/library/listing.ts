import {
  type CompiledLayout,
  compileLayout,
  declaredLanguages,
  GEOMETRY_PRESET_IDS,
  getGeometryPreset,
  homeRowLetters,
  type IndexEntry,
  LANGUAGE_PROFILES,
  LAYOUT_CATEGORIES,
  type Layout,
  type LayoutCategory,
  languageGaps,
  languageProfile,
  layoutCategory,
  lettersMissing,
  messageOf,
} from '@layerbench/core';
import { communityRef } from '../../community/ref.js';
import { customRef } from '../../custom/ref.js';
import type { SummaryEntry } from '../../engine/use-summaries.js';
import { variantRef } from '../../variants/ref.js';

/**
 * The Library's list, worked out from the layouts it has and the choices in Rank and filter: which
 * layouts it lists, how each is shown, what the filters count, and what is left out and why. Pure:
 * the view keeps each result in a memo on what it takes, and the cache that keeps a typed layout the
 * same object.
 */

/** Where a listed layout comes from: it came with the app, from the community, or is the user's own. */
export type Origin = 'bundled' | 'community' | 'custom';

const KEY_PREFIX: Record<Origin | 'variant', string> = {
  bundled: 'b',
  community: 'm',
  custom: 'c',
  variant: 'v',
};

/**
 * What a layout's score is kept under, here and in this browser's memory of the last ranking:
 * `b:<id>` for a bundled layout, `m:<id>` for a community one, `c:<id>` for a custom one, `v:<id>`
 * for a variant. The only place that spells it.
 */
export function listKey(origin: Origin | 'variant', id: string): string {
  return `${KEY_PREFIX[origin]}:${id}`;
}

/** A bundled or community layout, with its id and as compiled. */
export interface Source {
  id: string;
  layout: Layout;
  compiled: CompiledLayout;
}

/** The layouts that come with the app, each under its id, or its name where it has none. */
export function bundledSources(layouts: readonly Layout[]): Source[] {
  return layouts.map((layout) => ({
    id: layout.id ?? layout.name,
    layout,
    compiled: compileLayout(layout),
  }));
}

/**
 * The community layouts. Each was compiled once when it was read; one that will not compile is left
 * out, which only keeps the list safe if one does not.
 */
export function communitySources(layouts: readonly Layout[]): Source[] {
  return layouts.flatMap((layout) => {
    try {
      return [{ id: layout.id as string, layout, compiled: compileLayout(layout) }];
    } catch {
      return [];
    }
  });
}

/** Why a custom document that is there would not open, as its card says it. */
export function readFailure(got: { why: string; unreachable?: true }): string {
  return got.unreachable ? `It could not be loaded: ${got.why}` : `It cannot be read: ${got.why}`;
}

/**
 * The custom layouts read, compiled. One that parses but will not compile is listed without its
 * board, saying why.
 */
export function compileCustom(layouts: ReadonlyMap<string, Layout>): {
  compiled: Map<string, CompiledLayout>;
  failed: Map<string, string>;
} {
  const compiled = new Map<string, CompiledLayout>();
  const failed = new Map<string, string>();
  for (const [id, layout] of layouts) {
    try {
      compiled.set(id, compileLayout(layout));
    } catch (e) {
      failed.set(id, readFailure({ why: messageOf(e) }));
    }
  }
  return { compiled, failed };
}

/**
 * Each layout as it is ranked, by its key: typed without the features left out by `typed`, which the
 * view gives a cache of its own, so that a layout typed once stays the same object while it and the
 * features left out do.
 */
export function rankedLayouts(
  bundled: readonly Source[],
  community: readonly Source[],
  custom: ReadonlyMap<string, CompiledLayout>,
  typed: (compiled: CompiledLayout) => CompiledLayout,
  variants: ReadonlyMap<string, CompiledLayout> = new Map(),
): Map<string, CompiledLayout> {
  const out = new Map<string, CompiledLayout>();
  for (const { id, compiled } of bundled) out.set(listKey('bundled', id), typed(compiled));
  for (const { id, compiled } of community) out.set(listKey('community', id), typed(compiled));
  for (const [id, compiled] of custom) out.set(listKey('custom', id), typed(compiled));
  for (const [id, compiled] of variants) out.set(listKey('variant', id), typed(compiled));
  return out;
}

/**
 * A layout as the list shows it, whether it came with the app, from the community, or is custom. With
 * one of its variants ranked in its place (`base`), what is shown of it, scored and opened is that
 * variant's; what it is, `custom`, `community` and `id`, is the layout's still.
 */
export interface Listed {
  /** What its score is kept under: see `listKey`. */
  key: string;
  name: string;
  /** Its variants, by name; missing where it has none. */
  variants?: readonly IndexEntry[];
  /** The layout itself, where one of its variants is ranked in its place. */
  base?: Listed;
  custom: boolean;
  /** Accepted into the Library from someone else, read from the `layerbench-data` branch. */
  community: boolean;
  /** The bundled or community id, or the id it is kept under. */
  id: string;
  /** How a link names it: the bundled id, `community:<id>`, `custom:<id>` or `variant:<id>`. */
  ref: string;
  /** Missing while a custom document is still being read, or if it will not parse. */
  layout: Layout | undefined;
  /** Why a custom document will not open or compile, once it has been read and would not. */
  unreadable?: string;
  /** Missing as `layout` is, or if it will not compile. */
  compiled: CompiledLayout | undefined;
  /** Author, board and layers, and when a custom one last changed. */
  meta: string;
  /** The board's preset id, or `custom`: what the board filter goes by. */
  board: string;
  /** Worked out from its keys; missing while a custom document is still being read. */
  category: LayoutCategory | undefined;
  /**
   * The languages it declares, by their profiles' tags, English when it declares none: what the
   * language filter goes by. Missing while a custom document is still being read.
   */
  languages: string[] | undefined;
  /** The letters on its base layer's home row, what Home row sorts by; missing as `compiled` is. */
  homeRow: string | undefined;
}

/** The custom layouts: their index, and what reading and compiling each gave. */
export interface CustomDocs {
  entries: readonly IndexEntry[];
  /** Each document read, by id. */
  layouts: ReadonlyMap<string, Layout>;
  /** Why each that was there would not open, by id. */
  unreadable: ReadonlyMap<string, string>;
  compiled: ReadonlyMap<string, CompiledLayout>;
  /** Why each read that will not compile will not. */
  uncompiled: ReadonlyMap<string, string>;
}

/** Where a layout on a board of its own is filed among the boards. */
const CUSTOM_BOARD = 'custom';

function boardOf(layout: Layout | undefined, preset?: string): string {
  const id = preset ?? (layout && 'preset' in layout.geometry ? layout.geometry.preset : undefined);
  return id && GEOMETRY_PRESET_IDS.includes(id) ? id : CUSTOM_BOARD;
}

function boardLabel(id: string): string {
  if (id === CUSTOM_BOARD) return 'Other boards';
  // Every columnar board is split; the prefix only lengthens a list of them.
  return getGeometryPreset(id).name.replace(/^Split columnar /, '');
}

/** The languages the filter has a box for, in the order of their profiles. */
const LANGUAGE_TAGS = Object.keys(LANGUAGE_PROFILES);

/**
 * The languages a layout declares that the filter has a box for, by their profiles' tags (`pt-BR` is
 * `pt`), English when it declares none of them: a layout for a language the app has no profile for
 * is counted and filtered as one for English, rather than listed whatever is ticked.
 */
function filterLanguages(layout: Layout | undefined): string[] | undefined {
  if (!layout) return undefined;
  const known = declaredLanguages(layout.languages)
    .map((tag) => languageProfile(tag)?.tag)
    .filter((tag): tag is string => tag !== undefined);
  return declaredLanguages([...new Set(known)]);
}

function layerCount(n: number): string {
  return `${n} layer${n === 1 ? '' : 's'}`;
}

/** The parts of a card's line under its name that it has, one dot between each. */
function metaOf(parts: readonly (string | null | undefined)[]): string {
  return parts.filter(Boolean).join(' · ');
}

/** A bundled or a community layout, listed: the two differ only in key, flag and reference. */
function listSource({ id, layout, compiled }: Source, origin: 'bundled' | 'community'): Listed {
  const community = origin === 'community';
  return {
    key: listKey(origin, id),
    name: layout.name,
    custom: false,
    community,
    id,
    ref: community ? communityRef(id) : id,
    layout,
    compiled,
    meta: metaOf([layout.author, compiled.geometry.id, layerCount(compiled.layers.length)]),
    board: boardOf(layout),
    category: layoutCategory(layout),
    languages: filterLanguages(layout),
    homeRow: homeRowLetters(compiled),
  };
}

/** What is shown of a layout stored here, a custom one or a variant, as its index and documents have it. */
type Shown = Omit<Listed, 'custom' | 'community' | 'id' | 'ref' | 'variants' | 'base'>;

function shownFrom(
  entry: IndexEntry,
  docs: Omit<CustomDocs, 'entries'>,
  origin: 'custom' | 'variant',
): Shown {
  const layout = docs.layouts.get(entry.id);
  const compiled = docs.compiled.get(entry.id);
  return {
    key: listKey(origin, entry.id),
    name: entry.name,
    layout,
    unreadable: docs.unreadable.get(entry.id) ?? docs.uncompiled.get(entry.id),
    compiled,
    meta: metaOf([
      entry.author,
      entry.geometry,
      entry.layers ? layerCount(entry.layers) : null,
      entry.updatedAt ? `updated ${entry.updatedAt.slice(0, 10)}` : null,
    ]),
    board: boardOf(layout, entry.geometry),
    // One not read yet, or that will not compile, is in no category.
    category: compiled ? layoutCategory(layout as Layout) : undefined,
    languages: filterLanguages(layout),
    homeRow: compiled ? homeRowLetters(compiled) : undefined,
  };
}

function listCustom(entry: IndexEntry, docs: CustomDocs): Listed {
  return {
    ...shownFrom(entry, docs, 'custom'),
    custom: true,
    community: false,
    id: entry.id,
    ref: customRef(entry.id),
  };
}

/** The variants kept here, and what reading and compiling those ranked gave. */
export interface VariantDocs extends Omit<CustomDocs, 'entries'> {
  /** Those of each layout, by how a link names the layout. */
  of: ReadonlyMap<string, readonly IndexEntry[]>;
  /** Those ranked, by id, the latest chosen last. */
  ranked: readonly string[];
}

/** Which of a layout's variants is ranked in its place: the latest chosen of those there are. */
export function rankedOf(
  variants: readonly IndexEntry[],
  ranked: readonly string[],
): IndexEntry | null {
  const id = ranked.findLast((r) => variants.some((v) => v.id === r));
  return variants.find((v) => v.id === id) ?? null;
}

/**
 * The list with each layout's variants known to it, and the one ranked, if any, shown in its place:
 * still one of each layout, so what is counted does not change.
 */
export function withVariants(listed: readonly Listed[], docs: VariantDocs): Listed[] {
  return listed.map((item) => {
    const variants = docs.of.get(item.ref);
    if (!variants) return item;
    const ranked = rankedOf(variants, docs.ranked);
    const base = { ...item, variants };
    if (!ranked) return base;
    const { custom, community, id } = item;
    const ref = variantRef(ranked.id);
    return { ...shownFrom(ranked, docs, 'variant'), custom, community, id, ref, variants, base };
  });
}

/**
 * Bundled, community and custom layouts are one list, ranked together: a layout of one's own means
 * something next to the ones it would replace. A community layout is in the category its keys give
 * it, as one submitted is never standardized.
 */
export function listLayouts(
  bundled: readonly Source[],
  community: readonly Source[],
  custom: CustomDocs,
): Listed[] {
  return [
    ...bundled.map((source) => listSource(source, 'bundled')),
    ...community.map((source) => listSource(source, 'community')),
    ...custom.entries.map((entry) => listCustom(entry, custom)),
  ];
}

/** Which of the three sources Rank and filter leaves out of the list. */
export interface SourcesHidden {
  bundled: boolean;
  custom: boolean;
  community: boolean;
}

/** A bundled layout is one that came with the app: neither the user's own nor a community one. */
const isBundled = (item: Listed) => !item.custom && !item.community;

/**
 * The layouts the sources chosen leave: bundled, custom and community layouts can each be left out
 * of the list, and then they count on no board either.
 */
export function poolOf(listed: readonly Listed[], hide: SourcesHidden): Listed[] {
  return listed.filter(
    (item) =>
      !(hide.bundled && isBundled(item)) &&
      !(hide.custom && item.custom) &&
      !(hide.community && item.community),
  );
}

export interface BoardChoice {
  id: string;
  label: string;
  /** How many listed layouts are on it. */
  count: number;
}

export interface CategoryChoice {
  id: LayoutCategory;
  /** How many listed layouts are in it. */
  count: number;
}

export interface LanguageChoice {
  /** A tag of `LANGUAGE_PROFILES`. */
  tag: string;
  /** How many listed layouts declare it. */
  count: number;
}

/**
 * Every board, with how many layouts of the pool are on it: the whole list stays selectable even
 * when the sources chosen have no layout on a board. Layouts on a board of their own come last.
 */
export function boardChoices(pool: readonly Listed[]): BoardChoice[] {
  const counts = new Map<string, number>();
  for (const item of pool) counts.set(item.board, (counts.get(item.board) ?? 0) + 1);
  return [...GEOMETRY_PRESET_IDS, CUSTOM_BOARD].map((id) => ({
    id,
    label: boardLabel(id),
    count: counts.get(id) ?? 0,
  }));
}

/** The categories, each with how many layouts of the pool it has, the same way. */
export function categoryChoices(pool: readonly Listed[]): CategoryChoice[] {
  return LAYOUT_CATEGORIES.map((id) => ({
    id,
    count: pool.filter((item) => item.category === id).length,
  }));
}

/** The languages, each with how many layouts of the pool declare it; a layout for two counts in both. */
export function languageChoices(pool: readonly Listed[]): LanguageChoice[] {
  return LANGUAGE_TAGS.map((tag) => ({
    tag,
    count: pool.filter((item) => item.languages?.includes(tag)).length,
  }));
}

/** Whether every language's box is unticked. */
export function noLanguageTicked(hiddenLanguages: readonly string[]): boolean {
  return LANGUAGE_TAGS.every((tag) => hiddenLanguages.includes(tag));
}

/**
 * What Rank and filter hides beyond the sources: boards, categories and languages, by id, and every
 * layout without `name` in its name, unless it is empty.
 */
export interface Hidden {
  boards: readonly string[];
  categories: readonly string[];
  languages: readonly string[];
  name: string;
}

/** A name as it is looked for: with no accents, capitals or spaces around it. */
const plain = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** The name asked for is part of the layout's own, or of one of its variants', which its card has. */
function nameShown(item: Listed, hidden: Hidden): boolean {
  const part = plain(hidden.name);
  const names = [item.name, item.base?.name ?? '', ...(item.variants ?? []).map((v) => v.name)];
  return part === '' || names.some((name) => plain(name).includes(part));
}

function boardShown(item: Listed, hidden: Hidden): boolean {
  return !hidden.boards.includes(item.board);
}

/** A layout with no category yet, not read or one that will not compile, is never left out by it. */
function categoryShown(item: Listed, hidden: Hidden): boolean {
  return item.category === undefined || !hidden.categories.includes(item.category);
}

/**
 * A layout is listed while a language it declares is ticked, and one whose languages are not known
 * yet whatever is; with no language ticked nothing is, not even a layout for a language without a
 * box.
 */
function languageShown(item: Listed, hidden: Hidden): boolean {
  return (
    !noLanguageTicked(hidden.languages) &&
    (item.languages === undefined || item.languages.some((tag) => !hidden.languages.includes(tag)))
  );
}

/** The layouts of the pool listed: of the name, on a board, in a category and for a language chosen. */
export function shownOf(pool: readonly Listed[], hidden: Hidden): Listed[] {
  return pool.filter(
    (item) =>
      nameShown(item, hidden) &&
      boardShown(item, hidden) &&
      categoryShown(item, hidden) &&
      languageShown(item, hidden),
  );
}

/**
 * Why fewer layouts are listed than there are, for the line under the sort: each source switched
 * off, said only if the list has a layout from it, then what the filters leave out of the pool.
 */
export function leftOutOf(
  listed: readonly Listed[],
  pool: readonly Listed[],
  hide: SourcesHidden,
  hidden: Hidden,
): string[] {
  return [
    hide.bundled && listed.some(isBundled) ? 'without the bundled ones' : '',
    hide.custom && listed.some((item) => item.custom) ? 'without the custom ones' : '',
    hide.community && listed.some((item) => item.community) ? 'without the community ones' : '',
    pool.some((item) => !nameShown(item, hidden)) ? `named “${hidden.name.trim()}”` : '',
    pool.some((item) => !categoryShown(item, hidden)) ? 'in the categories chosen' : '',
    pool.some((item) => !languageShown(item, hidden)) ? 'in the languages chosen' : '',
    pool.some((item) => !boardShown(item, hidden)) ? 'on the boards chosen' : '',
  ].filter(Boolean);
}

/**
 * What is sent to be scored: each layout listed, under its key. A custom one not read yet is sent as
 * nothing, and one that will not compile as it is, so that it fails and shows as unscored.
 */
export function summaryEntriesOf(shown: readonly Listed[]): SummaryEntry[] {
  return shown.map((item) => ({ key: item.key, layout: item.layout ?? null }));
}

/** Letters a layout cannot type, of the text or of a language it says it is for. */
export interface Lacking {
  letters: string[];
  /** The languages that need them past a to z, by name: the text's, or one it says it is for. */
  languages: string[];
  /**
   * Whether it is rated all the same: not without a letter of a to z that the text has. The others
   * are only told. None changes its place in the list, which is the sort's alone.
   */
  rated: boolean;
  /** Whether the text has them, and so words of it were skipped for them. */
  fromText: boolean;
}

/**
 * What each layout, as ranked, cannot write, by its key: every letter the text needs, those of a to z
 * and those of its languages, as the share skipped is of them all, or else those of the first language
 * it says it is for and cannot write. One for Spanish without an ñ is not what it claims, whatever the
 * text. `typable` is what each types (`producibleSymbols`), and `untyped` what its score left out of
 * the text, once there is one.
 */
export function lackingOf(
  ranked: ReadonlyMap<string, CompiledLayout>,
  typable: ReadonlyMap<string, Set<string>>,
  corpusLanguage: string | undefined,
  untyped: (key: string) => readonly string[],
): Map<string, Lacking> {
  const out = new Map<string, Lacking>();
  for (const [key, compiled] of ranked) {
    const types = typable.get(key) ?? new Set();
    const basic = lettersMissing(corpusLanguage, types, untyped(key));
    const gaps = languageGaps(types, corpusLanguage, compiled.layout.languages);
    // The text's come before a language it only says it is for: words were skipped for them.
    const languages = basic.length > 0 && !gaps.fromText ? [] : gaps.languages;
    if (basic.length === 0 && languages.length === 0) continue;
    out.set(key, {
      letters: [...new Set([...basic, ...languages.flatMap((c) => c.missingRequired)])],
      languages: languages.map((c) => c.name),
      rated: basic.length === 0,
      fromText: basic.length > 0 || gaps.fromText,
    });
  }
  return out;
}

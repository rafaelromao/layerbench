import {
  type AnalysisSettings,
  DEFAULT_LAYOUT_ID,
  DEFAULT_SETTINGS,
  FEATURE_KINDS,
  type FeatureKind,
  isFeatureKind,
  type TextClass,
} from '@layerbench/core';
import { PRESET_IDS } from '@layerbench/core/rules';
import { communityId } from '../community/ref.js';
import { inlineBlob } from '../contract/share-contract.js';
import { customId } from '../custom/ref.js';
import { variantId } from '../variants/ref.js';

export { inlineRef } from '../contract/share-contract.js';

/**
 * The analysis parameters carried in the query string. This is a contract, not an implementation
 * detail: links are shared, so the parsing rules, the defaults and the omit-defaults
 * serialization decide what a shared link means.
 */

export type CaseMode = 'fold' | 'model';
export type Universe = 'no_space' | 'with_space';
export type HeatMode = 'usage' | 'sfb' | 'effort' | 'travel' | 'layer_taps';

export const HEAT_MODES: readonly HeatMode[] = ['usage', 'sfb', 'effort', 'travel', 'layer_taps'];

export interface Params {
  /** Bundled id, `custom:<id>`, `variant:<id>`, `community:<id>` or `inline:<blob>`. */
  layoutRef: string;
  corpus: string;
  corpus2: string | null;
  /** Share of the first corpus when two are mixed, 0–100. */
  mix: number;
  /** Preset id or `custom:<id>`. */
  preset: string;
  caseMode: CaseMode;
  textClass: TextClass;
  universe: Universe;
  layer: number;
  heat: HeatMode;
  sample: number;
  /** Special features the layout is typed without, as the Library ranks it. */
  without: FeatureKind[];
}

export const DEFAULT_PARAMS: Params = {
  layoutRef: DEFAULT_LAYOUT_ID,
  corpus: 'pt-br-general',
  corpus2: DEFAULT_SETTINGS.corpus2,
  mix: DEFAULT_SETTINGS.share,
  preset: 'layouts_doc',
  caseMode: DEFAULT_SETTINGS.caseMode,
  textClass: DEFAULT_SETTINGS.textClass,
  universe: DEFAULT_SETTINGS.universe,
  layer: 0,
  heat: 'usage',
  sample: DEFAULT_SETTINGS.sample,
  without: [...DEFAULT_SETTINGS.without],
};

/**
 * The Library ranks on English news unless the link says otherwise. Analyze and Compare keep
 * `DEFAULT_PARAMS.corpus`: that one is part of the link contract, this one only decides what a bare
 * visit to the Library shows.
 */
export const ENGLISH_CORPUS = 'en-general';

/** Sample sizes offered in the toolbar. */
export const SAMPLE_SIZES = [100_000, 300_000, 1_000_000] as const;

export type RawSearch = Record<string, string | undefined>;

function blankToNull(v: string | undefined): string | null {
  return v === undefined || v === '' ? null : v;
}

function int(v: string | undefined, fallback: number, min: number, max: number): number {
  if (v === undefined) return fallback;
  const n = Number.parseInt(v, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** Short URL spellings for the text class; the default is omitted from a link entirely. */
export const TEXT_CLASS_PARAM: Record<TextClass, string> = {
  letters: 'letters',
  'letters+digits': 'num',
  'letters+digits+symbols': 'sym',
};

function validTextClass(v: string | undefined): TextClass {
  if (v === 'num') return 'letters+digits';
  if (v === 'sym') return 'letters+digits+symbols';
  return 'letters';
}

/** `off=adaptive,combos`: known features only, each once, always in the same order. */
function validFeatures(v: string | undefined): FeatureKind[] {
  if (!v) return [];
  const asked = new Set(v.split(',').filter(isFeatureKind));
  return FEATURE_KINDS.filter((f) => asked.has(f));
}

function validPreset(v: string | undefined): string {
  if (v === undefined) return DEFAULT_PARAMS.preset;
  if (customId(v) !== null) return v;
  return (PRESET_IDS as readonly string[]).includes(v) ? v : DEFAULT_PARAMS.preset;
}

/**
 * Read parameters from a query string, falling back to defaults for anything missing or invalid. A
 * view with a default corpus of its own passes it as `corpus`.
 */
export function parseParams(raw: RawSearch, corpus: string = DEFAULT_PARAMS.corpus): Params {
  const heat = raw.heat as HeatMode | undefined;
  const corpus2 = blankToNull(raw.corpus2);
  return {
    layoutRef: raw.layout ?? raw.l ?? DEFAULT_PARAMS.layoutRef,
    corpus: raw.corpus ?? corpus,
    corpus2,
    mix: int(raw.mix, DEFAULT_PARAMS.mix, 0, 100),
    preset: validPreset(raw.rules),
    caseMode: raw.case === 'model' ? 'model' : 'fold',
    textClass: validTextClass(raw.text),
    universe: raw.space === '1' ? 'with_space' : 'no_space',
    layer: int(raw.layer, DEFAULT_PARAMS.layer, 0, 31),
    heat: heat && HEAT_MODES.includes(heat) ? heat : DEFAULT_PARAMS.heat,
    sample: int(raw.sample, DEFAULT_PARAMS.sample, 10_000, 5_000_000),
    without: validFeatures(raw.off),
  };
}

/**
 * Serialize parameters back to a query object, omitting everything left at its default. Layout and
 * corpus are always written, and the mix share only travels when a second corpus is selected.
 */
export function toSearch(p: Params, overrides: Partial<Params> = {}): RawSearch {
  const q = { ...p, ...overrides };
  const out: RawSearch = { layout: q.layoutRef, corpus: q.corpus };
  if (q.corpus2 !== null) {
    out.corpus2 = q.corpus2;
    if (q.mix !== DEFAULT_PARAMS.mix) out.mix = String(q.mix);
  }
  if (q.preset !== DEFAULT_PARAMS.preset) out.rules = q.preset;
  if (q.caseMode === 'model') out.case = 'model';
  if (q.textClass !== DEFAULT_PARAMS.textClass) out.text = TEXT_CLASS_PARAM[q.textClass];
  if (q.universe === 'with_space') out.space = '1';
  if (q.layer !== DEFAULT_PARAMS.layer) out.layer = String(q.layer);
  if (q.heat !== DEFAULT_PARAMS.heat) out.heat = q.heat;
  if (q.sample !== DEFAULT_PARAMS.sample) out.sample = String(q.sample);
  if (q.without.length > 0) out.off = q.without.join(',');
  return out;
}

/**
 * The query keys of the choices an analysis is made with, which every view that analyzes shares
 * and passes on: the text, the rules, what counts, the features typed without, space and shift,
 * and the sample. What is looked at (the layout, its layer, the heat) is each view's own.
 */
const SELECTION_KEYS = [
  'corpus',
  'corpus2',
  'mix',
  'rules',
  'case',
  'text',
  'space',
  'sample',
  'off',
];

function selectionOf(all: RawSearch): RawSearch {
  const out: RawSearch = {};
  for (const key of SELECTION_KEYS) if (all[key] !== undefined) out[key] = all[key];
  return out;
}

/** Those choices alone, as `toSearch` writes them, for a link into another view. */
export function selectionSearch(p: Params): RawSearch {
  return selectionOf(toSearch(p));
}

/** The same choices under another rule set, which a link names unless it is the default. */
export function withRules(selection: RawSearch, preset: string): RawSearch {
  const rules = preset === DEFAULT_PARAMS.preset ? undefined : preset;
  return selectionOf({ ...selection, rules });
}

/**
 * The same choices on another text, alone: one mixed into the text before is left out. The text they
 * are on already changes nothing.
 */
export function withCorpus(selection: RawSearch, corpus: string): RawSearch {
  if (selection.corpus === corpus) return selection;
  return selectionOf({ ...selection, corpus, corpus2: undefined, mix: undefined });
}

/**
 * The analysis settings a link names: the choices an analysis is made with, the rules by their
 * reference. A share left in a link without a second corpus mixes nothing, so it is not read.
 */
export function settingsOf(p: Params): AnalysisSettings<string> {
  return {
    corpus: p.corpus,
    corpus2: p.corpus2,
    share: p.corpus2 === null ? DEFAULT_PARAMS.mix : p.mix,
    caseMode: p.caseMode,
    textClass: p.textClass,
    sample: p.sample,
    without: p.without,
    rules: p.preset,
    universe: p.universe,
  };
}

/** Query string with keys in a stable order, so the same analysis always gives the same link. */
export function toQueryString(p: Params, overrides: Partial<Params> = {}): string {
  const search = toSearch(p, overrides);
  const sp = new URLSearchParams();
  for (const key of Object.keys(search).sort()) {
    const v = search[key];
    if (v !== undefined && v !== '') sp.set(key, v);
  }
  return sp.toString();
}

export type LayoutRefKind = 'bundled' | 'custom' | 'variant' | 'community' | 'inline';

export interface LayoutRef {
  kind: LayoutRefKind;
  /** Bundled, custom, variant or community id; for an inline layout, the compressed blob. */
  value: string;
}

/**
 * What a reference names, of the kinds a link can carry. A draft only this tab has
 * (`layout-session/local-draft.ts`) is not one of them: `openLayout` takes it before it asks, and
 * here it reads as a bundled id no layout has.
 */
export function parseLayoutRef(ref: string): LayoutRef {
  const blob = inlineBlob(ref);
  if (blob !== null) return { kind: 'inline', value: blob };
  // A custom id is a word; anything else in a link is left to be "not found".
  const id = customId(ref);
  if (id !== null) return { kind: 'custom', value: id };
  const variant = variantId(ref);
  if (variant !== null) return { kind: 'variant', value: variant };
  const community = communityId(ref);
  if (community !== null) return { kind: 'community', value: community };
  return { kind: 'bundled', value: ref };
}

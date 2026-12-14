import {
  type Bands,
  BUNDLED_LAYOUTS,
  CATEGORY_NAMES,
  type CompiledLayout,
  classifyBand,
  compileLayout,
  declaredLanguages,
  forRanking,
  freeName,
  GEOMETRY_PRESET_IDS,
  getGeometryPreset,
  homeRowLetters,
  keptInLibrary,
  LANGUAGE_PROFILES,
  LAYOUT_CATEGORIES,
  type Layout,
  type LayoutCategory,
  languageCovered,
  languageProfile,
  languagesToJudge,
  layoutCategory,
  layoutLanguageCoverage,
  layoutLanguages,
  NameTakenError,
  nameTaken,
  type RuleSet,
  toCanonicalJson,
  typedLayout,
} from '@layerbench/core';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { track } from '../analytics/client.js';
import {
  type LibraryTarget,
  maintainLibrary,
  type SubmitOutcome,
  useGitHubSession,
} from '../auth/github-session.js';
import { refreshCommunity, useCommunity } from '../community/community.js';
import { communityRef } from '../community/ref.js';
import { featureList } from '../components/FeatureSwitches.js';
import { formatValue, qualityBorder } from '../components/format.js';
import { HeatLegend } from '../components/HeatLegend.js';
import { HelpLink, HelpWord } from '../components/HelpLink.js';
import { LanguageChips, type PageText } from '../components/LanguageChips.js';
import { BandBadge } from '../components/Metrics.js';
import { NameDialog, type TakenLayout } from '../components/NameDialog.js';
import { readCustom } from '../custom/read.js';
import { customRef } from '../custom/ref.js';
import { retryingSaver, type SaveOptions } from '../custom/save-new.js';
import { effectiveHeat, type HeatSource } from '../engine/heat.js';
import { rankingKey } from '../engine/ranking-memory.js';
import {
  compareBy,
  type LayoutSummary,
  type SummaryEntry,
  useSummaries,
} from '../engine/use-summaries.js';
import { HELP, type HelpTopic, rulerHelp } from '../guide/help.js';
import { ProposedBadge } from '../proposals/ProposedBadge.js';
import { forgetProposal, proposalOf } from '../proposals/proposals.js';
import { useSettleProposals } from '../proposals/use-settle.js';
import { useRememberSelection } from '../state/selection.js';
import { useSession } from '../state/session.js';
import { toast } from '../state/toasts.js';
import { saveDestination } from '../storage/composite.js';
import { useCollection, useSettled, useStorage } from '../storage/use-storage.js';
import { addressTooLong } from '../url/address-budget.js';
import { encodeInline } from '../url/inline.js';
import {
  ENGLISH_CORPUS,
  HEAT_MODES,
  type HeatMode,
  inlineRef,
  type Params,
  parseParams,
  type RawSearch,
  settingsOf,
  toSearch,
} from '../url/params.js';
import { AnalyzeDestination } from './AnalyzeDestination.js';
import { ChangeDialog } from './library/ChangeDialog.js';
import { HeatControls } from './library/HeatControls.js';
import { useHoldPlace } from './library/hold-place.js';
import { ImportDialog } from './library/ImportDialog.js';
import { LayerPreview } from './library/LayerPreview.js';
import {
  type BoardChoice,
  type CategoryChoice,
  type LanguageChoice,
  RankFilters,
  SORTS,
} from './library/RankFilters.js';
import { type NewLayoutSpec, newLayout } from './new-layout.js';
import { SettingsDialog } from './SettingsDialog.js';
import { textLanguage, textName } from './text-of.js';
import { useAnalysisSettings } from './useAnalysisSettings.js';
import { useCorpora } from './useCorpora.js';

/** Where a layout on a board of its own is filed among the boards. */
const CUSTOM_BOARD = 'custom';

function boardOf(layout: Layout | undefined): string {
  return layout && 'preset' in layout.geometry ? layout.geometry.preset : CUSTOM_BOARD;
}

function boardLabel(id: string): string {
  if (id === CUSTOM_BOARD || !GEOMETRY_PRESET_IDS.includes(id)) return 'Other boards';
  // Every columnar board is split; the prefix only lengthens a list of them.
  return getGeometryPreset(id).name.replace(/^Split columnar /, '');
}

/** Characters named on a card before the list is cut short. */
const MISSING_SHOWN = 5;

/**
 * A language the layout cannot write: the text's, whose letters it skips, or one it says it is for,
 * which is only flagged because on this text it skipped nothing for it. Neither changes its place in
 * the list: that is the sort's alone.
 */
interface Lacking {
  language: string;
  letters: string[];
  /** Whether the language is the text's, so that the layout skips letters of it. */
  fromText: boolean;
}

/**
 * The bands of the two numbers a card shows, as the rule set ranked on gives them, and the part of
 * the guide that explains that set's ruler, where their badges lead.
 */
interface HeadlineBands {
  effort: Bands | null;
  sfb: Bands | null;
  ruler: HelpTopic;
}

function headlineBands(ruleSet: RuleSet | undefined, rulesRef: string): HeadlineBands {
  const bandsOf = (id: string) => ruleSet?.rules.find((r) => r.id === id)?.bands ?? null;
  return { effort: bandsOf('effort'), sfb: bandsOf('sfb'), ruler: rulerHelp(rulesRef) };
}

/**
 * One of a card's two numbers, with its band's badge and colour on its border, as Analyze's summary
 * shows it. A rule set that gives the metric no bands leaves it plain.
 */
function HeadlineStat({
  name,
  value,
  unit,
  bands,
  ruler,
}: {
  name: string;
  value: number | null;
  unit: 'effort' | 'percent';
  bands: Bands | null;
  ruler: HelpTopic;
}) {
  const band = classifyBand(value, bands);
  return (
    <div
      className={`flex items-center gap-1 rounded-box border px-1.5 py-0.5 ${qualityBorder(band)}`}
    >
      <dt className="opacity-60">{name}</dt>
      {/* The band is part of the value, so it is read with it. */}
      <dd className="m-0 flex items-center gap-1">
        <span className="font-mono tabular-nums">{formatValue(value, unit)}</span>
        <BandBadge band={band} ruler={ruler} />
      </dd>
    </div>
  );
}

/**
 * The two numbers every card shows, whether or not the list is sorted by them, and what the layout
 * left out of the text to get them.
 */
function Ranking({
  summary,
  bands,
  lacking,
}: {
  summary: LayoutSummary | undefined;
  bands: HeadlineBands;
  /** Letters a language the layout is held to needs that it cannot type. */
  lacking?: Lacking;
}) {
  if (!summary) {
    return <p className="text-xs opacity-50">scoring…</p>;
  }
  const missing =
    summary.missing.slice(0, MISSING_SHOWN).join(' ') +
    (summary.missing.length > MISSING_SHOWN ? ' …' : '');
  return (
    <>
      <dl className="flex flex-wrap gap-2 my-1 text-xs">
        <HeadlineStat
          name="Effort"
          value={summary.effort}
          unit="effort"
          bands={bands.effort}
          ruler={bands.ruler}
        />
        <HeadlineStat
          name="SFB"
          value={summary.sfb}
          unit="percent"
          bands={bands.sfb}
          ruler={bands.ruler}
        />
      </dl>
      {lacking?.fromText ? (
        <p className="lb-skips text-xs text-warning" title={`Letters ${lacking.language} needs`}>
          Cannot type {lacking.letters.join(' ')}: skips {summary.skipped.toFixed(2)}% of the text.
        </p>
      ) : (
        <>
          {lacking && (
            <p className="lb-lacks text-xs text-warning">
              Cannot type {lacking.letters.join(' ')}, which {lacking.language} needs.
            </p>
          )}
          {summary.skipped > 0 && (
            <p className="lb-skips text-xs opacity-60">
              Skips {summary.skipped.toFixed(2)}% of the text: {missing}
            </p>
          )}
        </>
      )}
    </>
  );
}

/** A layout as the list shows it, whether it came with the app, from the community, or is custom. */
interface Listed {
  /**
   * What its score is kept under: `b:<id>` for a bundled layout, `m:<id>` for a community one,
   * `c:<id>` for a custom one.
   */
  key: string;
  name: string;
  custom: boolean;
  /** Accepted into the Library from someone else, read from the `layerbench-data` branch. */
  community: boolean;
  /** The bundled or community id, or the id it is kept under. */
  id: string;
  /** How a link names it: the bundled id, `community:<id>` or `custom:<id>`. */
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

/** A bundled layout is one that came with the app: neither the user's own nor a community one. */
const isBundled = (item: Listed) => !item.custom && !item.community;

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

/** One card, the same for every layout; a custom or community one says so. */
function LayoutCard({
  item,
  typed,
  summary,
  bands,
  lacking,
  heat,
  heatMode,
  actions,
  proposal,
  merged,
  text,
  onText,
  hold,
}: {
  item: Listed;
  /** The layout as it is ranked, features left out, whose combos the board draws. */
  typed: CompiledLayout | undefined;
  summary: LayoutSummary | undefined;
  bands: HeadlineBands;
  lacking: Lacking | undefined;
  /** What its board's heat is drawn from, as it was scored; missing while it is being scored. */
  heat: HeatSource | null | undefined;
  /** What the heat measures; null leaves the board plain. */
  heatMode: HeatMode | null;
  /** Analyze, last so it is always flush right, and Delete to its left on a custom layout. */
  actions: ReactNode;
  /** The pull request of the change a custom layout holds, until it is settled. */
  proposal?: string;
  /** The change is merged, and this app, built before, does not have it yet. */
  merged?: boolean;
  /** The text the list is ranked on, which a language chip puts it on. */
  text: PageText;
  onText: (corpus: string) => void;
  /** Keeps this card where it is on the screen while the list is ranked again around it. */
  hold: (card: HTMLElement | null) => void;
}) {
  const card = useRef<HTMLElement>(null);
  return (
    <article ref={card} className="lb-library-card card bg-base-100 border border-base-300 min-w-0">
      <div className="card-body gap-2 px-1 py-3 sm:p-4">
        <header className="flex flex-wrap items-start justify-between gap-x-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2">
              <h3 className="font-semibold text-sm">{item.name}</h3>
              {item.custom && (
                <span className="badge badge-outline badge-primary badge-xs">custom</span>
              )}
              {item.community && (
                <span className="badge badge-outline badge-secondary badge-xs">community</span>
              )}
              {proposal && <ProposedBadge href={proposal} merged={merged} />}
              {item.category && (
                <HelpWord
                  help={HELP.categories}
                  word={CATEGORY_NAMES[item.category]}
                  className="lb-category badge badge-ghost badge-xs"
                />
              )}
            </div>
            {item.meta && <p className="text-xs opacity-60">{item.meta}</p>}
            {/* What the layout can write: a language it is for but cannot fully type is marked,
                the difference between "supports Spanish" and "supports Spanish except ñ". */}
            {item.compiled && (
              <LanguageChips
                coverage={layoutLanguages(item.compiled)}
                text={text}
                // Held before the ranking changes, so the place it is kept at is the one it has now.
                onText={(corpus) => {
                  hold(card.current);
                  onText(corpus);
                }}
                className="mt-0.5"
              />
            )}
          </div>
          <div className="ml-auto flex shrink-0 gap-1">{actions}</div>
          {/* The card's whole width, below the actions: beside them, a phone has no room for both
              numbers on one row. */}
          <div className="basis-full min-w-0">
            <Ranking summary={summary} bands={bands} lacking={lacking} />
          </div>
        </header>
        {item.unreadable && (
          <p className="text-error text-xs whitespace-pre-line [overflow-wrap:anywhere]">
            {item.unreadable}
          </p>
        )}
        {item.compiled && (
          <LayerPreview
            id={
              item.custom
                ? `kb-custom-${item.id}`
                : item.community
                  ? `kb-community-${item.id}`
                  : `kb-${item.id}`
            }
            compiled={item.compiled}
            typed={typed}
            name={item.name}
            // With the heat off a card's board does not change as its heat arrives, so it is not
            // told of it: the board is drawn again only when its layout moves.
            heat={heatMode === null ? undefined : heat}
            heatMode={heatMode}
          />
        )}
        {item.layout?.description && (
          // A description may carry a link, which would otherwise hold the card, and the whole list
          // with it, wider than a phone.
          <p className="text-xs opacity-70 whitespace-pre-line [overflow-wrap:anywhere]">
            {item.layout.description}
          </p>
        )}
        {item.layout?.link && (
          <p className="text-xs opacity-70 [overflow-wrap:anywhere]">
            <a className="link" href={item.layout.link} target="_blank" rel="noopener noreferrer">
              {item.layout.link}
            </a>
          </p>
        )}
      </div>
    </article>
  );
}

/**
 * New layout: a name, a board, a starting point, and whether it gets number and symbol layers. A
 * name a custom layout has is offered to overwrite that one, or to be changed.
 */
function NewLayoutDialog({
  initialName,
  taken,
  onCreate,
}: {
  /** A name no custom layout has yet. */
  initialName: string;
  taken: (name: string) => TakenLayout | null;
  onCreate: (spec: NewLayoutSpec, opts?: SaveOptions) => void;
}) {
  const [open, setOpen] = useState(false);
  const [rest, setRest] = useState<Omit<NewLayoutSpec, 'name'>>({
    geometry: '3x5+2',
    start: 'empty',
    defaultLayers: false,
  });

  return (
    <>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen(true)}>
        New layout
      </button>
      {open && (
        <NameDialog
          title="New layout"
          nameLabel="New layout name"
          initialName={initialName}
          submitLabel="Create and edit"
          taken={taken}
          onSubmit={(name) => {
            setOpen(false);
            onCreate({ ...rest, name });
          }}
          onOverwrite={(name, layout) => {
            setOpen(false);
            onCreate({ ...rest, name }, { overwrite: layout.id });
          }}
          onClose={() => setOpen(false)}
        >
          <label className="form-control">
            <span className="label-text text-xs">Board</span>
            <select
              aria-label="New layout board"
              className="select select-sm select-bordered"
              value={rest.geometry}
              onChange={(e) => setRest({ ...rest, geometry: e.target.value })}
            >
              {GEOMETRY_PRESET_IDS.map((id) => (
                <option key={id} value={id}>
                  {getGeometryPreset(id).name}
                </option>
              ))}
            </select>
          </label>

          <label className="form-control">
            <span className="label-text text-xs">Start from</span>
            <select
              aria-label="New layout starting point"
              className="select select-sm select-bordered"
              value={rest.start}
              onChange={(e) =>
                setRest({ ...rest, start: e.target.value as NewLayoutSpec['start'] })
              }
            >
              <option value="empty">An empty board</option>
              <option value="qwerty">Qwerty, to rearrange</option>
            </select>
          </label>

          <label className="label cursor-pointer justify-start gap-2">
            <input
              type="checkbox"
              aria-label="Add the default layers"
              className="checkbox checkbox-sm"
              checked={rest.defaultLayers}
              onChange={(e) => setRest({ ...rest, defaultLayers: e.target.checked })}
            />
            <span className="label-text text-xs">
              Add the default layers: numbers, symbols, accents
            </span>
          </label>
        </NameDialog>
      )}
    </>
  );
}

function reportLongAddress() {
  toast.error('This URL would be too long. Choose a smaller layout.');
}

export function LibraryView() {
  const storage = useStorage();
  const navigate = useNavigate();
  const custom = useCollection('layouts');

  const bundled = useMemo(
    () =>
      BUNDLED_LAYOUTS.map((layout) => ({
        id: layout.id ?? layout.name,
        layout,
        compiled: compileLayout(layout),
      })),
    [],
  );

  // Community layouts: those kept in this browser at once, then read afresh each time the Library
  // opens, so one accepted since appears without a deploy.
  const communityLayouts = useCommunity((s) => s.layouts);
  const communityStatus = useCommunity((s) => s.status);
  const communityError = useCommunity((s) => s.error);
  useEffect(() => {
    refreshCommunity();
  }, []);
  const community = useMemo(
    () =>
      communityLayouts.flatMap((layout) => {
        try {
          return [{ id: layout.id as string, layout, compiled: compileLayout(layout) }];
        } catch {
          // Each was compiled once when it was read; this only keeps the list safe if one is not.
          return [];
        }
      }),
    [communityLayouts],
  );

  // Ranking is on the analysis settings in the link, so it agrees with what Analyze would show; the
  // sample is capped, as twenty-odd layouts are typed one after another, and the status line names
  // it, so nobody takes it for Analyze's.
  const search = useSearch({ strict: false }) as RawSearch;
  const params = useMemo(() => parseParams(search, ENGLISH_CORPUS), [search]);
  const ranking = useMemo(() => forRanking(settingsOf(params)), [params]);
  useRememberSelection(params);
  const settings = useAnalysisSettings(ranking);
  const corpora = useCorpora();
  const corpusName = textName(ranking, corpora);
  const corpusLanguage = textLanguage(ranking, corpora);

  /** The choice lives in the link, so a ranking can be shared and survives a reload. */
  const setParams = useCallback(
    (overrides: Partial<Params>) => {
      // No layout is being looked at here; the one `toSearch` always writes would only be noise.
      const next = toSearch(params, overrides);
      const { layout: _layout, ...rest } = next;
      if (addressTooLong('library', rest, window.location.origin)) {
        reportLongAddress();
        return;
      }
      // The same view, written again: the page stays where it was scrolled to.
      navigate({ to: '/library', search: rest as never, replace: true, resetScroll: false });
    },
    [navigate, params],
  );
  /** A language chip ranks the whole list on its language's text, alone. */
  const rankOn = useCallback((corpus: string) => setParams({ corpus, corpus2: null }), [setParams]);
  /**
   * The card whose chip was pressed stays where it is on the screen while the list is sorted again
   * around it, as its scores land, until the reader takes the page back.
   */
  const hold = useHoldPlace();
  /**
   * Analyze opens on what the cards were ranked on, the capped sample included, so a layout opened
   * from here shows the numbers its card showed.
   */
  const analyzeSearch = useCallback(
    (layoutRef: string) => toSearch(params, { layoutRef, sample: ranking.sample }),
    [params, ranking.sample],
  );
  const openInAnalyze = useCallback(
    (ref: string) => {
      const destination = analyzeSearch(ref);
      if (addressTooLong('analyze', destination, window.location.origin)) {
        reportLongAddress();
        return;
      }
      navigate({ to: '/analyze', search: destination as never });
    },
    [analyzeSearch, navigate],
  );
  const analyzeCard = (ref: string, name: string) => {
    const destination = analyzeSearch(ref);
    const label = `Analyze ${name}`;
    return (
      <AnalyzeDestination search={destination} label={label} className="btn btn-primary btn-xs">
        Analyze
      </AnalyzeDestination>
    );
  };
  const sortBy = useSession((s) => s.librarySort);
  const setSortBy = useSession((s) => s.setLibrarySort);

  // Custom layouts are listed from their index; ranking needs the documents themselves.
  const [customLayouts, setCustomLayouts] = useState<Map<string, Layout>>(() => new Map());
  // Why each that would not open did not: its card says so, and every other layout is listed.
  const [customUnreadable, setCustomUnreadable] = useState<Map<string, string>>(() => new Map());
  useEffect(() => {
    let cancelled = false;
    (async () => {
      // All at once: from GitHub, each is a round trip of its own.
      const read = await Promise.all(
        custom.entries.map(
          async (entry) => [entry.id, await readCustom(storage, 'layouts', entry.id)] as const,
        ),
      );
      if (cancelled) return;
      const layouts = new Map<string, Layout>();
      const unreadable = new Map<string, string>();
      for (const [id, got] of read) {
        if (got.status === 'read') layouts.set(id, got.doc);
        else if (got.status === 'unreadable')
          unreadable.set(
            id,
            got.unreachable
              ? `It could not be loaded: ${got.why}`
              : `It cannot be read: ${got.why}`,
          );
      }
      setCustomLayouts(layouts);
      setCustomUnreadable(unreadable);
    })();
    return () => {
      cancelled = true;
    };
  }, [custom.entries, storage]);

  const [customCompiled, customUncompiled] = useMemo(() => {
    const out = new Map<string, CompiledLayout>();
    const failed = new Map<string, string>();
    for (const [id, layout] of customLayouts) {
      try {
        out.set(id, compileLayout(layout));
      } catch (e) {
        // A document that parses but will not compile is listed without its board, saying why.
        failed.set(id, `It cannot be read: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    return [out, failed] as const;
  }, [customLayouts]);

  // Each layout as it is ranked: typed without the features left out, as the engine types it. The
  // cards draw the layout's keys as written and its combos as typed, as Analyze does.
  // A layout typed once stays the same object while it and the features left out do: the community
  // list arriving, or a custom layout saved, then neither types the others again nor closes the
  // combos dialog on their cards.
  const { without } = params;
  const typedOnce = useRef(new WeakMap<CompiledLayout, { off: string; typed: CompiledLayout }>());
  const ranked = useMemo(() => {
    const off = without.join(',');
    const typed = (compiled: CompiledLayout) => {
      const hit = typedOnce.current.get(compiled);
      if (hit?.off === off) return hit.typed;
      const fresh = typedLayout(compiled, without);
      typedOnce.current.set(compiled, { off, typed: fresh });
      return fresh;
    };
    const out = new Map<string, CompiledLayout>();
    for (const { id, compiled } of bundled) out.set(`b:${id}`, typed(compiled));
    for (const { id, compiled } of community) out.set(`m:${id}`, typed(compiled));
    for (const [id, compiled] of customCompiled) out.set(`c:${id}`, typed(compiled));
    return out;
  }, [bundled, community, customCompiled, without]);

  // Bundled, community and custom layouts are one list, ranked together: a layout of one's own means
  // something next to the ones it would replace. A community layout is in the category its keys
  // give it, as one submitted is never standardized.
  const listed: Listed[] = useMemo(
    () => [
      ...bundled.map(({ id, layout, compiled }) => ({
        key: `b:${id}`,
        name: layout.name,
        custom: false,
        community: false,
        id,
        ref: id,
        layout,
        compiled,
        meta: [layout.author, compiled.geometry.id, layerCount(compiled.layers.length)]
          .filter(Boolean)
          .join(' · '),
        board: boardOf(layout),
        category: layoutCategory(layout),
        languages: filterLanguages(layout),
        homeRow: homeRowLetters(compiled),
      })),
      ...community.map(({ id, layout, compiled }) => ({
        key: `m:${id}`,
        name: layout.name,
        custom: false,
        community: true,
        id,
        ref: communityRef(id),
        layout,
        compiled,
        meta: [layout.author, compiled.geometry.id, layerCount(compiled.layers.length)]
          .filter(Boolean)
          .join(' · '),
        board: boardOf(layout),
        category: layoutCategory(layout),
        languages: filterLanguages(layout),
        homeRow: homeRowLetters(compiled),
      })),
      ...custom.entries.map((entry) => ({
        key: `c:${entry.id}`,
        name: entry.name,
        custom: true,
        community: false,
        id: entry.id,
        ref: customRef(entry.id),
        layout: customLayouts.get(entry.id),
        unreadable: customUnreadable.get(entry.id) ?? customUncompiled.get(entry.id),
        compiled: customCompiled.get(entry.id),
        meta: [
          entry.author,
          entry.geometry,
          entry.layers ? layerCount(entry.layers) : null,
          entry.updatedAt ? `updated ${entry.updatedAt.slice(0, 10)}` : null,
        ]
          .filter(Boolean)
          .join(' · '),
        board: entry.geometry ?? boardOf(customLayouts.get(entry.id)),
        // One not read yet, or that will not compile, is in no category.
        category: customCompiled.has(entry.id)
          ? layoutCategory(customLayouts.get(entry.id) as Layout)
          : undefined,
        languages: filterLanguages(customLayouts.get(entry.id)),
        homeRow: customCompiled.has(entry.id)
          ? homeRowLetters(customCompiled.get(entry.id) as CompiledLayout)
          : undefined,
      })),
    ],
    [
      bundled,
      community,
      custom.entries,
      customLayouts,
      customUnreadable,
      customCompiled,
      customUncompiled,
    ],
  );

  // Bundled, custom and community layouts can each be left out of the list, and then they count on
  // no board either.
  const hideBundled = useSession((s) => s.hideBundled);
  const hideCustom = useSession((s) => s.hideCustom);
  const hideCommunity = useSession((s) => s.hideCommunity);
  const pool = useMemo(
    () =>
      listed.filter(
        (item) =>
          !(hideBundled && isBundled(item)) &&
          !(hideCustom && item.custom) &&
          !(hideCommunity && item.community),
      ),
    [listed, hideBundled, hideCustom, hideCommunity],
  );

  // The boards the listed layouts are on, in the order the presets are offered, each with how
  // many layouts it has; only shown boards are listed, and only listed layouts are scored.
  const hiddenBoards = useSession((s) => s.hiddenBoards);
  const boards: BoardChoice[] = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of pool) counts.set(item.board, (counts.get(item.board) ?? 0) + 1);
    const order = [...GEOMETRY_PRESET_IDS, CUSTOM_BOARD];
    return [...counts]
      .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))
      .map(([id, count]) => ({ id, label: boardLabel(id), count }));
  }, [pool]);
  // The categories, each with how many layouts it has, the same way.
  const hiddenCategories = useSession((s) => s.hiddenCategories);
  const categories: CategoryChoice[] = useMemo(
    () =>
      LAYOUT_CATEGORIES.map((id) => ({
        id,
        count: pool.filter((item) => item.category === id).length,
      })),
    [pool],
  );
  const categoryShown = useCallback(
    (item: Listed) => item.category === undefined || !hiddenCategories.includes(item.category),
    [hiddenCategories],
  );
  // The languages, each with how many layouts declare it; a layout for two counts in both.
  const hiddenLanguages = useSession((s) => s.hiddenLanguages);
  const languages: LanguageChoice[] = useMemo(
    () =>
      LANGUAGE_TAGS.map((tag) => ({
        tag,
        count: pool.filter((item) => item.languages?.includes(tag)).length,
      })),
    [pool],
  );
  const noLanguage = LANGUAGE_TAGS.every((tag) => hiddenLanguages.includes(tag));
  // With no language ticked nothing is listed, not even a layout for a language without a box.
  const languageShown = useCallback(
    (item: Listed) =>
      !noLanguage &&
      (item.languages === undefined ||
        item.languages.some((tag) => !hiddenLanguages.includes(tag))),
    [hiddenLanguages, noLanguage],
  );
  const shownListed = useMemo(
    () =>
      pool.filter(
        (item) => !hiddenBoards.includes(item.board) && categoryShown(item) && languageShown(item),
      ),
    [pool, hiddenBoards, categoryShown, languageShown],
  );
  /** Why fewer layouts are listed than there are, for the line under the sort. */
  const leftOut = [
    hideBundled && listed.some(isBundled) ? 'without the bundled ones' : '',
    hideCustom && listed.some((item) => item.custom) ? 'without the custom ones' : '',
    hideCommunity && listed.some((item) => item.community) ? 'without the community ones' : '',
    pool.some((item) => !categoryShown(item)) ? 'in the categories chosen' : '',
    pool.some((item) => !languageShown(item)) ? 'in the languages chosen' : '',
    pool.some((item) => hiddenBoards.includes(item.board)) ? 'on the boards chosen' : '',
  ].filter(Boolean);
  const shownKeys = useMemo(() => new Set(shownListed.map((item) => item.key)), [shownListed]);

  const summaryEntries: SummaryEntry[] = useMemo(
    () =>
      [
        ...bundled.map(({ id, layout }) => ({ key: `b:${id}`, layout })),
        ...community.map(({ id, layout }) => ({ key: `m:${id}`, layout })),
        // One that will not compile is still sent, so it fails and shows as unscored.
        ...custom.entries.map((e) => ({
          key: `c:${e.id}`,
          layout: customLayouts.get(e.id) ?? null,
        })),
      ].filter((entry) => shownKeys.has(entry.key)),
    [bundled, community, custom.entries, customLayouts, shownKeys],
  );
  // The last ranking on the same settings is what the list opens with.
  const rankingContext = rankingKey(ranking);
  // Nothing is scored until the rule set is read, and a rule set that will not open scores nothing.
  // How the boards are looked at is this browser's choice, not the link's. A mode a later version
  // no longer has, read back from storage, is usage.
  const heatOn = useSession((s) => s.libraryHeat);
  const setHeatOn = useSession((s) => s.setLibraryHeat);
  const storedMode = useSession((s) => s.libraryHeatMode);
  const heatMode = HEAT_MODES.includes(storedMode) ? storedMode : 'usage';
  const setHeatMode = useSession((s) => s.setLibraryHeatMode);
  const { summaries, heats, pending } = useSummaries(
    settings.status === 'failed' ? [] : summaryEntries,
    settings.settings,
    rankingContext,
    heatOn,
  );
  // Every layout is scored by one rule set, so one lacking the rule a mode asks for says it for all.
  const heatFallback = useMemo(
    () => heatOn && [...heats.values()].some((h) => h && effectiveHeat(h, heatMode) !== heatMode),
    [heatOn, heats, heatMode],
  );
  const bands = useMemo(
    () => headlineBands(settings.settings?.rules, settings.linked.rules),
    [settings.settings, settings.linked.rules],
  );

  // A layout that cannot type letters the corpus's language needs skips them, and says so on its card;
  // it is not held back for it, the list being in the order of the sort alone. A layout is held to
  // the languages it says it is for as well, but only flagged for those: one for Spanish without an
  // ñ is not what it claims, yet on this text it skipped nothing for it.
  const lacking = useMemo(() => {
    const out = new Map<string, Lacking>();
    const fromText = new Set(languagesToJudge(corpusLanguage));
    const check = (key: string, compiled: CompiledLayout) => {
      for (const tag of languagesToJudge(corpusLanguage, compiled.layout.languages)) {
        const coverage = layoutLanguageCoverage(compiled, tag);
        if (coverage && !languageCovered(coverage)) {
          out.set(key, {
            language: coverage.name,
            letters: coverage.missingRequired,
            fromText: fromText.has(tag),
          });
          return;
        }
      }
    };
    for (const [key, compiled] of ranked) check(key, compiled);
    return out;
  }, [corpusLanguage, ranked]);
  // Every layout failing at once means the corpus or rule set is at fault, not the layouts.
  const unscored =
    summaries.size > 0 && [...summaries.values()].every((s) => s.effort === null && s.sfb === null);

  // The chosen order applies from the first score on: each layout takes its place as its score
  // lands, and those still being scored wait below the ranked ones.
  const sorted = useMemo(
    () => [...shownListed].sort(compareBy(sortBy, summaries)),
    [shownListed, sortBy, summaries],
  );

  /** An import opened before it is saved travels whole in the link, as an unsaved edit does. */
  const openInAnalyzer = useCallback(
    async (layout: Layout) => {
      const blob = await encodeInline(layout);
      openInAnalyze(inlineRef(blob));
    },
    [openInAnalyze],
  );

  /**
   * A save that found its name taken, waiting to hear whether to overwrite or what else to call it.
   * An overwrite refused is of a name kept twice, in the gists and in this browser: only another
   * name gets past it, so it is not offered again.
   */
  const [clash, setClash] = useState<{
    layout: Layout;
    message: string;
    taken: TakenLayout;
    overwrite: boolean;
    settle: (id: string | null) => void;
  } | null>(null);

  // The changes proposed from custom layouts here, each kept beside its copy.
  const proposals = useCollection('proposals');

  /**
   * Save as a custom layout of its own, and say so by the layout's name: the id is only for links.
   * Where another custom layout has the name, it asks first whether to overwrite that one or to
   * call this one something else, and settles once answered: with the id saved under, or null.
   */
  const saver = useRef(retryingSaver());
  const saveNew = useCallback(
    async (layout: Layout, message: string, opts: SaveOptions = {}): Promise<string | null> => {
      try {
        const { id } = await saver.current(storage, layout, message, opts);
        // A layout made or put in place here is no proposal's copy.
        if (await forgetProposal(storage, id).catch(() => false)) proposals.refresh();
        custom.refresh();
        track('layout_saved', {
          destination: saveDestination(storage),
        });
        toast.info(`Saved ${layout.name}`);
        return id;
      } catch (e) {
        if (e instanceof NameTakenError) {
          custom.refresh();
          const overwrite = opts.overwrite === undefined;
          return new Promise((settle) =>
            setClash({ layout, message, taken: e.taken, overwrite, settle }),
          );
        }
        track('operation_failed', { operation: 'save', category: 'other' });
        toast.error(`Save failed: ${e instanceof Error ? e.message : String(e)}`);
        return null;
      }
    },
    [storage, custom, proposals],
  );

  /** The custom layout that already goes by a name, if any. */
  const takenBy = useCallback(
    (name: string) => nameTaken(custom.entries, name, null),
    [custom.entries],
  );

  const saveToLibrary = useCallback(
    async (layout: Layout) => (await saveNew(layout, `Import layout ${layout.name}`)) !== null,
    [saveNew],
  );

  const createLayout = useCallback(
    async (spec: NewLayoutSpec, opts?: SaveOptions) => {
      const layout = newLayout(spec);
      const id = await saveNew(layout, `Create layout ${spec.name}`, opts);
      if (id) {
        track('layout_created', { template: spec.defaultLayers ? 'default' : 'blank' });
        openInAnalyze(customRef(id));
      }
    },
    [saveNew, openInAnalyze],
  );

  /** A keymap read from a file goes straight to Analyze, saved, so nothing about it is lost. */
  const importKeymap = useCallback(
    async (layout: Layout) => {
      const id = await saveNew(layout, `Import keymap-drawer layout ${layout.name}`);
      if (id) {
        track('layout_imported', { format: 'yaml' });
        openInAnalyze(customRef(id));
      }
    },
    [saveNew, openInAnalyze],
  );

  // A change proposed from a custom layout stays with it until its pull request is done: merged,
  // the copy goes, the Library having it; closed, the copy stays a custom layout of its own.
  const [proposalUrls, setProposalUrls] = useState<ReadonlyMap<string, string>>(new Map());
  useEffect(() => {
    let live = true;
    void Promise.all(
      proposals.entries.map(async (e) => [e.id, (await proposalOf(storage, e.id))?.url] as const),
    ).then((pairs) => {
      if (live) setProposalUrls(new Map(pairs.flatMap(([id, url]) => (url ? [[id, url]] : []))));
    });
    return () => {
      live = false;
    };
  }, [proposals.entries, storage]);
  // A merged change leaves its copy once the app has it, which is when this page is loaded after
  // the deploy that follows the merge: until then the copy stays, and is told as merged.
  const landing = useSettleProposals(storage, useSettled(), () => {
    custom.refresh();
    proposals.refresh();
  });

  // A maintainer's change to the Library: asked about, then a pull request.
  const maintainer = useGitHubSession((s) => s.status === 'signed-in' && s.maintainer);
  const [change, setChange] = useState<{
    title: string;
    question: string;
    refusal: string | null;
    run: () => Promise<SubmitOutcome>;
  } | null>(null);
  const targetOf = (item: Listed): LibraryTarget => ({
    kind: item.custom ? 'custom' : item.community ? 'community' : 'bundled',
    id: item.id,
  });
  const deleteFromLibrary = (item: Listed) =>
    setChange({
      title: `Delete ${item.name}`,
      question: `This opens a pull request that takes ${item.name} out of the Library${
        item.community ? "'s community layouts" : ''
      }. It goes once the pull request is merged.`,
      refusal: item.community ? null : keptInLibrary(item.id),
      run: () => maintainLibrary('delete', targetOf(item)),
    });
  const promote = (item: Listed) =>
    setChange({
      title: `Promote ${item.name}`,
      question: `This opens a pull request that adds ${item.name} to the layouts that come with the app${
        item.community ? ', moved from the community layouts' : ''
      }. It joins them once the pull request is merged.`,
      // The Library never lists two layouts under one name.
      refusal: BUNDLED_LAYOUTS.some((l) => l.name === item.name)
        ? `a layout that comes with the app is called ${item.name}; rename this one first`
        : null,
      run: async () =>
        item.layout
          ? maintainLibrary(
              'promote',
              targetOf(item),
              // A layout saved without languages is the Library's English: a bundled one must say so.
              toCanonicalJson({
                ...item.layout,
                id: item.id,
                languages: declaredLanguages(item.layout.languages),
              }),
            )
          : { kind: 'failed', error: 'the layout could not be read' },
    });

  const remove = useCallback(
    async (id: string, name: string) => {
      if (!window.confirm(`Delete ${name}?`)) return;
      try {
        await storage.delete('layouts', id);
        toast.info(`Deleted ${name}`);
        custom.refresh();
        // A change proposed from it goes with it: no layout saved there later inherits it.
        if (await forgetProposal(storage, id).catch(() => false)) proposals.refresh();
      } catch (e) {
        toast.error(`Delete failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
    [storage, custom, proposals],
  );

  return (
    <div className="space-y-6">
      <h1 className="sr-only">Library</h1>
      <div className="flex flex-wrap items-center gap-2">
        <NewLayoutDialog
          initialName={freeName(
            'My layout',
            custom.entries.map((e) => e.name),
          )}
          taken={takenBy}
          onCreate={createLayout}
        />
        <ImportDialog
          canSave={custom.available}
          onOpen={openInAnalyzer}
          onSave={saveToLibrary}
          onImportKeymap={importKeymap}
        />
        {clash && (
          <NameDialog
            title="Save under another name"
            nameLabel="Name of the layout"
            initialName={clash.layout.name}
            submitLabel="Save"
            // The one the save heard of is taken even before the custom layouts are read again.
            taken={(name) => nameTaken([clash.taken, ...custom.entries], name, null)}
            onSubmit={(name) => {
              setClash(null);
              void saveNew({ ...clash.layout, name }, clash.message).then(clash.settle);
            }}
            onOverwrite={
              clash.overwrite
                ? (name, taken) => {
                    setClash(null);
                    const layout = { ...clash.layout, name };
                    void saveNew(layout, clash.message, { overwrite: taken.id }).then(clash.settle);
                  }
                : undefined
            }
            onClose={() => {
              setClash(null);
              clash.settle(null);
            }}
          />
        )}
        <p className="text-xs opacity-70">
          Start from an empty board or import yours. Or open any layout below in Analyze and change
          it.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <SettingsDialog title="Rank and filter" icon>
          <RankFilters
            params={params}
            onChange={setParams}
            corpora={corpora}
            boards={boards}
            categories={categories}
            languages={languages}
            bundledCount={bundled.length}
            customCount={custom.entries.length}
            communityCount={community.length}
          />
        </SettingsDialog>
        <fieldset className="join" aria-label="Sort layouts by">
          <legend className="text-xs opacity-70 float-left mr-2 self-center">Sort by</legend>
          {SORTS.map(([key, label]) => (
            // daisyUI draws a radio styled as a button from its accessible name.
            <input
              key={key}
              type="radio"
              name="library-sort"
              aria-label={label}
              className="join-item btn btn-xs"
              checked={sortBy === key}
              onChange={() => setSortBy(key)}
            />
          ))}
        </fieldset>
        <HelpLink help={HELP.sorting} />
        <HeatControls on={heatOn} mode={heatMode} onToggle={setHeatOn} onMode={setHeatMode} />
      </div>

      <div className="space-y-1">
        {/* What the choices in Rank and filter leave out, so they are visible without opening it. */}
        <p className="text-xs opacity-70 empty:hidden" aria-live="polite">
          {leftOut.length > 0
            ? `${shownListed.length} of ${listed.length} layouts, ${leftOut.join(', ')}.`
            : ''}
        </p>
        <p className="text-xs opacity-60" aria-live="polite">
          {settings.status === 'reading'
            ? `Scoring layouts once the rule set ${settings.rulesName} is read…`
            : settings.status === 'failed'
              ? `Could not score the layouts: ${settings.error}.`
              : pending > 0
                ? `Scoring layouts on a sample of ${ranking.sample.toLocaleString('en-US')} symbols… ${summaryEntries.length - pending} of ${summaryEntries.length}`
                : unscored
                  ? `Could not score the layouts on ${corpusName}.`
                  : `Lower is better for both. Ranked on a sample of ${ranking.sample.toLocaleString('en-US')} symbols of ${corpusName}, ${settings.rulesName}${
                      without.length > 0 ? `, typed without ${featureList(without)}` : ''
                    }.`}
        </p>
        {heatOn && <HeatLegend mode={heatMode} fallback={heatFallback} />}
      </div>

      <section className="space-y-2" aria-labelledby="library-layouts">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="library-layouts" className="text-sm uppercase tracking-wide opacity-60">
            Layouts
          </h2>
          {!custom.available && (
            <span className="badge badge-warning badge-sm">storage unavailable</span>
          )}
          {communityStatus === 'failed' && (
            <span className="badge badge-warning badge-sm">
              {community.length > 0
                ? 'community layouts as last read'
                : 'community layouts unavailable'}
            </span>
          )}
          {communityStatus === 'partial' && (
            <span className="badge badge-warning badge-sm" title={communityError ?? undefined}>
              some community layouts not read
            </span>
          )}
          {custom.entries.length === 0 && (
            <span className="text-xs opacity-70">
              Nothing custom yet. Save from Analyze, or import one.
            </span>
          )}
        </div>
        {/* Rank and filter can leave nothing to list: the page says why rather than stand empty. */}
        {sorted.length === 0 && (
          <p className="text-sm opacity-70">
            {noLanguage && pool.length > 0
              ? 'No language is ticked in Rank and filter, so no layout is listed. Tick one to list the layouts for it.'
              : 'No layout is left by the choices in Rank and filter.'}
          </p>
        )}
        <div className="-mx-2 sm:mx-0 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {sorted.map((item) => (
            <LayoutCard
              key={item.key}
              item={item}
              typed={ranked.get(item.key)}
              summary={summaries.get(item.key)}
              bands={bands}
              lacking={lacking.get(item.key)}
              // A rule set that will not open scores nothing, and so has no heat to wait for.
              heat={settings.status === 'failed' ? null : heats.get(item.key)}
              heatMode={heatOn ? heatMode : null}
              proposal={item.custom ? proposalUrls.get(item.id) : undefined}
              merged={item.custom && landing.has(item.id)}
              text={params}
              onText={rankOn}
              hold={hold}
              actions={
                <>
                  {maintainer && (item.custom || item.community) && (
                    <button
                      type="button"
                      aria-label={`Promote ${item.name}`}
                      className="btn btn-xs"
                      onClick={() => promote(item)}
                    >
                      Promote
                    </button>
                  )}
                  {maintainer && !item.custom && (
                    <button
                      type="button"
                      aria-label={`Delete ${item.name} from the Library`}
                      className="btn btn-xs"
                      onClick={() => deleteFromLibrary(item)}
                    >
                      Delete
                    </button>
                  )}
                  {item.custom && (
                    <button
                      type="button"
                      aria-label={`Delete ${item.name}`}
                      className="btn btn-xs"
                      onClick={() => remove(item.id, item.name)}
                    >
                      Delete
                    </button>
                  )}
                  {analyzeCard(item.ref, item.name)}
                </>
              }
            />
          ))}
        </div>
      </section>
      {change && (
        <ChangeDialog
          title={change.title}
          question={change.question}
          refusal={change.refusal}
          confirm="Open the pull request"
          run={change.run}
          onClose={() => setChange(null)}
        />
      )}
    </div>
  );
}

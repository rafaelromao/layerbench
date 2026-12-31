import {
  type Bands,
  BUNDLED_LAYOUTS,
  CATEGORY_NAMES,
  type CompiledLayout,
  classifyBand,
  declaredLanguages,
  forRanking,
  freeName,
  GEOMETRY_PRESET_IDS,
  getGeometryPreset,
  keptInLibrary,
  type Layout,
  layoutLanguages,
  messageOf,
  NameTakenError,
  nameTaken,
  producibleSymbols,
  type Rule,
  type RuleSet,
  toCanonicalJson,
  typedLayout,
  type Unit,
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
import { featureList } from '../components/FeatureSwitches.js';
import { formatValue } from '../components/format.js';
import { HeatLegend } from '../components/HeatLegend.js';
import { HelpLink, HelpWord } from '../components/HelpLink.js';
import { LanguageChips, type PageText } from '../components/LanguageChips.js';
import { BandBadge } from '../components/Metrics.js';
import { NameDialog, type TakenLayout } from '../components/NameDialog.js';
import { customRef } from '../custom/ref.js';
import { retryingSaver, type SaveOptions } from '../custom/save-new.js';
import { effectiveHeat, type HeatSource } from '../engine/heat.js';
import { HIGHER_IS_BETTER } from '../engine/metric-direction.js';
import { rankingKey } from '../engine/ranking-memory.js';
import { compareBy, type LayoutSummary, useSummaries } from '../engine/use-summaries.js';
import { HELP, type HelpTopic, rulerHelp } from '../guide/help.js';
import { ProposedBadge } from '../proposals/ProposedBadge.js';
import { forgetProposal, proposalOf } from '../proposals/proposals.js';
import { useSettleProposals } from '../proposals/use-settle.js';
import { useLibraryName } from '../state/library-name.js';
import { useRememberSelection } from '../state/selection.js';
import { useSession } from '../state/session.js';
import { toast } from '../state/toasts.js';
import { saveDestination } from '../storage/composite.js';
import { useCollection, useSettled, useStorage } from '../storage/use-storage.js';
import { encodeInline } from '../url/inline.js';
import { writeSearch } from '../url/navigate.js';
import {
  HEAT_MODES,
  type HeatMode,
  inlineRef,
  type Params,
  parseParams,
  type RawSearch,
  settingsOf,
  toSearch,
} from '../url/params.js';
import { useGroupedVariants, variantName } from '../variants/base.js';
import { variantCount, variantId } from '../variants/ref.js';
import { deleteVariants, listVariantsOf, savedSince } from '../variants/variants.js';
import { AnalyzeDestination } from './AnalyzeDestination.js';
import { ChangeDialog } from './library/ChangeDialog.js';
import { HeatControls } from './library/HeatControls.js';
import { useHoldPlace } from './library/hold-place.js';
import { ImportDialog } from './library/ImportDialog.js';
import { LayerPreview } from './library/LayerPreview.js';
import {
  boardChoices,
  bundledSources,
  categoryChoices,
  communitySources,
  compileCustom,
  type Lacking,
  type Listed,
  lackingOf,
  languageChoices,
  leftOutOf,
  listLayouts,
  noLanguageTicked,
  poolOf,
  rankedLayouts,
  rankedOf,
  shownOf,
  summaryEntriesOf,
  withVariants,
} from './library/listing.js';
import { RankFilters, SORTS } from './library/RankFilters.js';
import { useLayoutDocs } from './library/use-layout-docs.js';
import { type NewLayoutSpec, newLayout } from './new-layout.js';
import { SettingsDialog } from './SettingsDialog.js';
import { textLanguage, textName } from './text-of.js';
import { useAnalysisSettings } from './useAnalysisSettings.js';
import { useCorpora } from './useCorpora.js';

/** Characters named on a card before the list is cut short. */
const MISSING_SHOWN = 5;

/**
 * The bands of the numbers a card shows, as the rule set ranked on gives them, and the part of
 * the guide that explains that set's ruler, where their badges lead.
 */
interface HeadlineBands {
  effort: Bands | null;
  sfb: Bands | null;
  extra?: Rule;
  ruler: HelpTopic;
}

function headlineBands(
  ruleSet: RuleSet | undefined,
  rulesRef: string,
  extra?: Rule,
): HeadlineBands {
  const bandsOf = (id: string) => ruleSet?.rules.find((r) => r.id === id)?.bands ?? null;
  return { effort: bandsOf('effort'), sfb: bandsOf('sfb'), extra, ruler: rulerHelp(rulesRef) };
}

/**
 * One of a card's numbers, with its rating, as Analyze's summary shows it. A rule set that gives the metric no bands leaves it plain.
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
  unit: Unit;
  bands: Bands | null;
  ruler: HelpTopic;
}) {
  const band = classifyBand(value, bands);
  return (
    <div className="flex items-center gap-1 rounded-box border border-base-300 px-1.5 py-0.5">
      <dt className="opacity-60 wrap-anywhere">{name}</dt>
      {/* The band is part of the value, so it is read with it. */}
      <dd className="m-0 flex items-center gap-1">
        <span className="font-mono tabular-nums">{formatValue(value, unit)}</span>
        <BandBadge band={band} ruler={ruler} />
      </dd>
    </div>
  );
}

/**
 * The numbers on a card, including the chosen metric, and what the layout
 * left out of the text to get them.
 */
function Ranking({
  summary,
  bands,
  lacking,
}: {
  summary: LayoutSummary | undefined;
  bands: HeadlineBands;
  /** Letters it cannot type, of the text or of a language it says it is for. */
  lacking?: Lacking;
}) {
  if (!summary) {
    return <p className="text-xs opacity-50">scoring…</p>;
  }
  // Without a letter of a to z the words left out flatter both numbers: shown, and not rated.
  const rated = lacking?.rated !== false;
  const extra = bands.extra;
  const metric = extra && summary.metrics?.[extra.id];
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
          bands={rated ? bands.effort : null}
          ruler={bands.ruler}
        />
        <HeadlineStat
          name="SFB"
          value={summary.sfb}
          unit="percent"
          bands={rated ? bands.sfb : null}
          ruler={bands.ruler}
        />
        {extra && (
          <HeadlineStat
            name={extra.label ?? extra.id}
            value={metric?.[0] ?? null}
            unit={metric?.[1] ?? 'percent'}
            bands={rated ? (extra.bands ?? null) : null}
            ruler={bands.ruler}
          />
        )}
      </dl>
      {lacking?.fromText ? (
        <p
          className="lb-skips text-xs lb-warn"
          title={
            lacking.languages.length > 0
              ? `Letters of ${lacking.languages.join(' and ')}`
              : undefined
          }
        >
          Cannot type {lacking.letters.join(' ')}: {rated ? '' : 'not rated, and '}skips{' '}
          {summary.skipped.toFixed(2)}% of the text.
        </p>
      ) : (
        <>
          {lacking && (
            <p className="lb-lacks text-xs lb-warn">
              Cannot type {lacking.letters.join(' ')}, which {lacking.languages.join(' and ')}{' '}
              needs.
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

/** How many variants a layout has, and which of them, or the layout itself, its card and its place are of. */
function RankedChoice({
  item,
  variants,
  onRank,
}: {
  item: Listed;
  variants: NonNullable<Listed['variants']>;
  onRank: (variant: string | null) => void;
}) {
  const base = item.base ?? item;
  return (
    <label className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
      <span className="opacity-70">{variantCount(variants.length)}, ranking</span>
      <select
        aria-label={`Ranked for ${base.name}`}
        className="select select-xs select-bordered w-auto max-w-full"
        value={item.base ? (variantId(item.ref) ?? '') : ''}
        onChange={(e) => onRank(e.target.value || null)}
      >
        <option value="">{base.name}</option>
        {variants.map((v) => (
          <option key={v.id} value={v.id}>
            {variantName(v, variants)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** One card, the same for every layout; a custom or community one says so. */
function LayoutCard({
  item,
  onRank,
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
  /** Rank one of its variants, by id, or, for null, the layout itself. */
  onRank: (variant: string | null) => void;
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
            {item.base && <p className="text-xs opacity-70">variant of {item.base.name}</p>}
            {item.meta && <p className="text-xs opacity-60">{item.meta}</p>}
            {item.variants && (
              <RankedChoice
                item={item}
                variants={item.variants}
                // Held as a language chip holds it: the list is ranked again around the card.
                onRank={(variant) => {
                  hold(card.current);
                  onRank(variant);
                }}
              />
            )}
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
            // Another layout in the card is looked at from its first layer.
            key={item.key}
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

  const bundled = useMemo(() => bundledSources(BUNDLED_LAYOUTS), []);

  // Community layouts: those kept in this browser at once, then read afresh each time the Library
  // opens, so one accepted since appears without a deploy.
  const communityLayouts = useCommunity((s) => s.layouts);
  const communityStatus = useCommunity((s) => s.status);
  const communityError = useCommunity((s) => s.error);
  useEffect(() => {
    refreshCommunity();
  }, []);
  const community = useMemo(() => communitySources(communityLayouts), [communityLayouts]);

  // Ranking is on the analysis settings in the link, so it agrees with what Analyze would show; the
  // sample is capped, as twenty-odd layouts are typed one after another, and the status line names
  // it, so nobody takes it for Analyze's.
  const search = useSearch({ strict: false }) as RawSearch;
  const params = useMemo(() => parseParams(search), [search]);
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
      // The same view, written again: the page stays where it was scrolled to.
      writeSearch(navigate, 'library', rest, {
        replace: true,
        resetScroll: false,
        refused: reportLongAddress,
      });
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
      writeSearch(navigate, 'analyze', analyzeSearch(ref), { refused: reportLongAddress });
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
  const savedSort = useSession((s) => s.librarySort);
  const choices = useMemo(
    () =>
      settings.settings?.rules.rules.filter(
        (r) => r.enabled !== false && r.id !== 'effort' && r.id !== 'sfb',
      ) ?? [],
    [settings.settings],
  );
  const extra = choices.find((r) => savedSort === `metric:${r.id}`);
  const sortBy = extra || SORTS.some(([key]) => key === savedSort) ? savedSort : 'effort';
  const higherFirst = extra?.bands?.direction
    ? extra.bands.direction === 'higher_is_better'
    : !!extra && HIGHER_IS_BETTER.has(extra.id);
  const direction = extra
    ? `${higherFirst ? 'Higher' : 'Lower'} is better for ${extra.label ?? extra.id}.`
    : 'Lower is better for both.';
  const setSortBy = useSession((s) => s.setLibrarySort);

  // Custom layouts are listed from their index; ranking needs the documents themselves. Of the
  // variants only those ranked in their layouts' place are read, as only they are scored.
  const { layouts: customLayouts, unreadable: customUnreadable } = useLayoutDocs(
    'layouts',
    custom.entries,
  );
  const variants = useCollection('variants');
  const variantsOf = useGroupedVariants(variants.entries, custom.entries).of;
  const rankedVariants = useSession((s) => s.rankedVariants);
  const rankVariant = useSession((s) => s.rankVariant);
  const rankedEntries = useMemo(
    () => [...variantsOf.values()].flatMap((list) => rankedOf(list, rankedVariants) ?? []),
    [variantsOf, rankedVariants],
  );
  // One is ranked for each layout. One that gained the variants of another, as when the copy of a
  // change proposed to it goes, may have two chosen: the latest stands and the other is dropped, so
  // that with the latest gone the card goes back to the layout.
  useEffect(() => {
    for (const list of variantsOf.values()) {
      const ids = list.map((v) => v.id);
      const chosen = rankedVariants.filter((id) => ids.includes(id));
      if (chosen.length > 1) rankVariant(ids, rankedOf(list, rankedVariants)?.id ?? null);
    }
  }, [variantsOf, rankedVariants, rankVariant]);
  const { layouts: variantLayouts, unreadable: variantUnreadable } = useLayoutDocs(
    'variants',
    rankedEntries,
  );
  const { compiled: variantCompiled, failed: variantUncompiled } = useMemo(
    () => compileCustom(variantLayouts),
    [variantLayouts],
  );

  const { compiled: customCompiled, failed: customUncompiled } = useMemo(
    () => compileCustom(customLayouts),
    [customLayouts],
  );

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
    return rankedLayouts(bundled, community, customCompiled, typed, variantCompiled);
  }, [bundled, community, customCompiled, variantCompiled, without]);

  // Bundled, community and custom layouts are one list, ranked together.
  const layoutsListed = useMemo(
    () =>
      listLayouts(bundled, community, {
        entries: custom.entries,
        layouts: customLayouts,
        unreadable: customUnreadable,
        compiled: customCompiled,
        uncompiled: customUncompiled,
      }),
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
  // Each once, whatever variants it has: one of them ranked is shown in its layout's place.
  const listed = useMemo(
    () =>
      withVariants(layoutsListed, {
        of: variantsOf,
        ranked: rankedVariants,
        layouts: variantLayouts,
        unreadable: variantUnreadable,
        compiled: variantCompiled,
        uncompiled: variantUncompiled,
      }),
    [
      layoutsListed,
      variantsOf,
      rankedVariants,
      variantLayouts,
      variantUnreadable,
      variantCompiled,
      variantUncompiled,
    ],
  );

  // Bundled, custom and community layouts can each be left out of the list, and then they count on
  // no board either.
  const hideBundled = useSession((s) => s.hideBundled);
  const hideCustom = useSession((s) => s.hideCustom);
  const hideCommunity = useSession((s) => s.hideCommunity);
  const pool = useMemo(
    () => poolOf(listed, { bundled: hideBundled, custom: hideCustom, community: hideCommunity }),
    [listed, hideBundled, hideCustom, hideCommunity],
  );

  // Keep the full board list selectable even when the chosen sources have no matching layouts.
  const hiddenBoards = useSession((s) => s.hiddenBoards);
  const boards = useMemo(() => boardChoices(pool), [pool]);
  // The categories, each with how many layouts it has, the same way.
  const hiddenCategories = useSession((s) => s.hiddenCategories);
  const categories = useMemo(() => categoryChoices(pool), [pool]);
  // The languages, each with how many layouts declare it; a layout for two counts in both.
  const hiddenLanguages = useSession((s) => s.hiddenLanguages);
  const languages = useMemo(() => languageChoices(pool), [pool]);
  const noLanguage = noLanguageTicked(hiddenLanguages);
  const name = useLibraryName((s) => s.name);
  const shownListed = useMemo(
    () =>
      shownOf(pool, {
        boards: hiddenBoards,
        categories: hiddenCategories,
        languages: hiddenLanguages,
        name,
      }),
    [pool, hiddenBoards, hiddenCategories, hiddenLanguages, name],
  );
  /** Why fewer layouts are listed than there are, for the line under the sort. */
  const leftOut = leftOutOf(
    listed,
    pool,
    { bundled: hideBundled, custom: hideCustom, community: hideCommunity },
    { boards: hiddenBoards, categories: hiddenCategories, languages: hiddenLanguages, name },
  );

  const summaryEntries = useMemo(() => summaryEntriesOf(shownListed), [shownListed]);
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
    () => headlineBands(settings.settings?.rules, settings.linked.rules, extra),
    [settings.settings, settings.linked.rules, extra],
  );

  // What each layout cannot write of the text's language, or of one it says it is for.
  const typable = useMemo(
    () => new Map([...ranked].map(([key, compiled]) => [key, producibleSymbols(compiled)])),
    [ranked],
  );
  const lacking = useMemo(
    () => lackingOf(ranked, typable, corpusLanguage, (key) => summaries.get(key)?.missing ?? []),
    [corpusLanguage, ranked, typable, summaries],
  );
  // Every layout failing at once means the corpus or rule set is at fault, not the layouts.
  const unscored =
    summaries.size > 0 && [...summaries.values()].every((s) => s.effort === null && s.sfb === null);

  // The chosen order applies from the first score on: each layout takes its place as its score
  // lands, and those still being scored wait below the ranked ones.
  const sorted = useMemo(
    () => [...shownListed].sort(compareBy(sortBy, summaries, higherFirst)),
    [shownListed, sortBy, summaries, higherFirst],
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
        toast.error(`Save failed: ${messageOf(e)}`);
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
  // the release that has the merge: until then the copy stays, and is told as merged.
  const landing = useSettleProposals(storage, useSettled(), () => {
    custom.refresh();
    variants.refresh();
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
  const bundle = (item: Listed) =>
    setChange({
      title: `Bundle ${item.name}`,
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
              'bundle',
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

  /**
   * Delete a custom layout, and its variants with it: the layout first, so none goes without it, and
   * then those that are of it still. They are read when it is asked for, as this page may have listed
   * them before another tab renamed it, and nothing is deleted while they are not known to be all, or
   * while one was saved, in another browser say, since this page listed it.
   */
  const remove = useCallback(
    async ({ id, name }: Listed) => {
      const ref = customRef(id);
      try {
        const its = await listVariantsOf(storage, ref);
        if (!its.whole) {
          toast.error(
            `${name} was not deleted: your GitHub account did not say which variants it has. Try again.`,
          );
          return;
        }
        if (savedSince(variants.entries, its.variants)) {
          variants.refresh();
          toast.error(
            `${name} was not deleted: a variant of it was saved since this page listed them. Look at them and try again.`,
          );
          return;
        }
        const n = its.variants.length;
        const what = n === 0 ? name : `${name} and its ${variantCount(n)}`;
        if (!window.confirm(`Delete ${what}?`)) return;
        await storage.delete('layouts', id);
        const left = await deleteVariants(storage, its.variants, ref);
        if (left.length === 0) toast.info(`Deleted ${what}`);
        else {
          const names = left.map((v) => v.name);
          const [noun, are] = left.length === 1 ? ['variant', 'is'] : ['variants', 'are'];
          toast.error(
            `Deleted ${name}, but not its ${noun} ${names.join(', ')}, which ${are} still in the layout lists`,
          );
        }
        custom.refresh();
        variants.refresh();
        // A change proposed from it goes with it: no layout saved there later inherits it.
        if (await forgetProposal(storage, id).catch(() => false)) proposals.refresh();
      } catch (e) {
        toast.error(`Delete failed: ${messageOf(e)}`);
      }
    },
    [storage, custom, variants, proposals],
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
        <fieldset className="join max-sm:[&_.btn]:px-1.5" aria-label="Sort layouts by">
          <legend className="text-xs opacity-70 float-left mr-2 self-center max-sm:sr-only">
            Sort by
          </legend>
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
          <label
            className={`join-item btn btn-xs relative has-focus-visible:outline-2 has-disabled:btn-disabled ${extra ? 'btn-primary' : ''}`}
          >
            More ▾
            <select
              aria-label="More metrics"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              disabled={choices.length === 0}
              value={extra?.id ?? ''}
              onChange={(event) => setSortBy(`metric:${event.target.value}`)}
            >
              <option value="" disabled hidden>
                More metrics
              </option>
              {choices.map((rule) => (
                <option key={rule.id} value={rule.id}>
                  {rule.label ?? rule.id}
                </option>
              ))}
            </select>
          </label>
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
                  : `${direction} Ranked on a sample of ${ranking.sample.toLocaleString('en-US')} symbols of ${corpusName}, ${settings.rulesName}${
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
          {sorted.map((item) => {
            // What the card's actions but Analyze act on, whichever of its variants is ranked.
            const own = item.base ?? item;
            return (
              <LayoutCard
                // The card stays the layout's own whichever of its variants is ranked in its place.
                key={own.key}
                item={item}
                onRank={(variant) =>
                  rankVariant(
                    (item.variants ?? []).map((v) => v.id),
                    variant,
                  )
                }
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
                        aria-label={`Bundle ${own.name}`}
                        className="btn btn-xs"
                        onClick={() => bundle(own)}
                      >
                        Bundle
                      </button>
                    )}
                    {maintainer && !item.custom && (
                      <button
                        type="button"
                        aria-label={`Delete ${own.name} from the Library`}
                        className="btn btn-xs"
                        onClick={() => deleteFromLibrary(own)}
                      >
                        Delete
                      </button>
                    )}
                    {item.custom && (
                      <button
                        type="button"
                        aria-label={`Delete ${own.name}`}
                        className="btn btn-xs"
                        onClick={() => remove(own)}
                      >
                        Delete
                      </button>
                    )}
                    {analyzeCard(item.ref, item.name)}
                  </>
                }
              />
            );
          })}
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

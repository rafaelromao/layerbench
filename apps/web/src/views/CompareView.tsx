import {
  BUNDLED_IDS,
  type CompiledLayout,
  type CorpusManifest,
  languageGaps,
  layoutLanguages,
  producibleSymbols,
  toCanonicalJson,
} from '@layerbench/core';
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { track } from '../analytics/client.js';
import { isCommunityRef } from '../community/ref.js';
import { BAR_SETTINGS } from '../components/bar-button.js';
import { Collapsible } from '../components/Collapsible.js';
import { ErrorAlert } from '../components/ErrorAlert.js';
import { FamilyFilter, useFamilyShown } from '../components/FamilyFilter.js';
import { featureList } from '../components/FeatureSwitches.js';
import { formatValue } from '../components/format.js';
import { HeatLegend } from '../components/HeatLegend.js';
import { HeatNote } from '../components/HeatNote.js';
import { HeatSelect } from '../components/HeatSelect.js';
import { HelpLink } from '../components/HelpLink.js';
import { LanguageChips } from '../components/LanguageChips.js';
import { LegendButton, type LegendEntry } from '../components/LegendDialog.js';
import { BandBadge, isHeadline } from '../components/Metrics.js';
import { LanguageGaps, NotRated } from '../components/NotRated.js';
import { PreviewBoard } from '../components/PreviewBoard.js';
import { SummaryStrip } from '../components/SummaryStrip.js';
import { useMediaQuery, WIDE } from '../components/use-media-query.js';
import { useSwipe } from '../components/use-swipe.js';
import { isInlineRef } from '../contract/share-contract.js';
import { useAnalysisClient } from '../engine/client-context.js';
import {
  effectiveHeat,
  expandPositions,
  HEAT_LABELS,
  heatMap,
  heatPeak,
  layerShare,
} from '../engine/heat.js';
import type { AnalyzeRequest, ReportDTO } from '../engine/protocol.js';
import { type AnalysisState, useAnalysis } from '../engine/use-analysis.js';
import { ExportImageButton } from '../export/ExportImageButton.js';
import { type ShareImage, ShareImageDialog } from '../export/ShareImageDialog.js';
import { compareImage, unsavedVersion } from '../export/share-image.js';
import { HELP, rulerShown } from '../guide/help.js';
import { tabDrafts } from '../layout-session/drafts.js';
import { isLocalDraft } from '../layout-session/local-draft.js';
import { layoutSnapshot, snapshotRef } from '../layout-session/open.js';
import { freezeLink } from '../sharing/link-choice.js';
import { useRememberSelection } from '../state/selection.js';
import { toast } from '../state/toasts.js';
import { useCollection, useStorage } from '../storage/use-storage.js';
import { writeSearch } from '../url/navigate.js';
import { type Params, parseParams, type RawSearch, settingsOf, toSearch } from '../url/params.js';
import { publishedCatalog } from '../url/published-catalog.js';
import { captureShareOffer, type ShareOffer } from '../url/share-offer.js';
import { storedRef } from '../variants/ref.js';
import { SampleSelect, SettingsFields } from './AnalysisSelects.js';
import { AnalyzeDestination } from './AnalyzeDestination.js';
import { compareRows } from './compare-rows.js';
import { LayoutOptions } from './LayoutOptions.js';
import { useRated } from './rated.js';
import { SettingsDialog, settingsSummary } from './SettingsDialog.js';
import { ShareButton } from './ShareButton.js';
import { textLanguage } from './text-of.js';
import { useAnalysisSettings } from './useAnalysisSettings.js';
import { type LayoutState, useLayout, useTypedLayout } from './useLayout.js';

const DEFAULT_B = 'qwerty';

/** Capture a side only when it belongs to the reference currently selected. */
async function capturedLayoutRef(ref: string, loaded: LayoutState): Promise<string | null> {
  if (!loaded.layout || !loaded.compiled || loaded.ref !== ref) return null;
  if (isLocalDraft(ref)) {
    const { id: _own, ...rest } = loaded.layout;
    return (
      await layoutSnapshot(loaded.storedId === null ? rest : { ...rest, id: loaded.storedId })
    ).ref;
  }
  if (loaded.storedId === null || isInlineRef(ref)) return ref;
  return snapshotRef(loaded.layout, loaded.storedId);
}

/** The languages a side cannot write, as Analyze tells them. */
function gapsOf(typed: CompiledLayout | null, textLanguage: string | undefined) {
  return typed
    ? languageGaps(producibleSymbols(typed), textLanguage, typed.layout.languages).languages
    : [];
}

function parsedLayer(value: string | undefined): number {
  if (value === undefined || !/^(0|[1-9]\d*)$/.test(value)) return 0;
  const layer = Number(value);
  return layer <= 31 ? layer : 0;
}

/**
 * What a side's heat is drawn from: its report once it answers the layout and settings on show,
 * `null` where there will be none, missing while it is being made. A report of the layout before,
 * or of other settings, would put its heat on keys it was not measured on.
 */
function heatSource(
  loaded: LayoutState,
  request: AnalyzeRequest | null,
  analysis: AnalysisState,
  settingsFailed: boolean,
): ReportDTO | null | undefined {
  if (settingsFailed || loaded.error || analysis.error !== null) return null;
  return analysis.report && analysis.answered === request ? analysis.report : undefined;
}

/** Whether a finger there turns the layers, is in a popup over the page, or pans a page zoomed in. */
const notForSwap = (at: Element) =>
  at.closest('[data-turns-layers], dialog') !== null || (window.visualViewport?.scale ?? 1) > 1.01;

/**
 * Keep the page where it is scrolled while the cards trade places. A browser keeps what is in view in
 * place when the page changes above it, and would scroll after the card to its new one.
 */
function stayScrolled() {
  const { style } = document.documentElement;
  style.overflowAnchor = 'none';
  // Until the frame after the one that draws the change.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      style.overflowAnchor = '';
    }),
  );
}

/** Changes which of the two cards is first, and says which way they are. */
function SwapButton({
  swapped,
  onClick,
  className,
}: {
  swapped: boolean;
  onClick: () => void;
  className: string;
}) {
  return (
    <button
      type="button"
      className={`btn btn-xs btn-outline shrink-0 ${className}`}
      aria-pressed={swapped}
      title={`Show Layout ${swapped ? 'A' : 'B'} first`}
      onClick={onClick}
    >
      Swap
    </button>
  );
}

export function CompareView() {
  const search = useSearch({ strict: false }) as RawSearch;
  return <ComparePage search={search} />;
}

function ComparePage({ search }: { search: RawSearch }) {
  const navigate = useNavigate();
  const router = useRouter();
  const shareRevision = useRef(0);
  useEffect(() => {
    const unsubscribe = router.history.subscribe(() => {
      shareRevision.current += 1;
    });
    return () => {
      shareRevision.current += 1;
      unsubscribe();
    };
  }, [router]);
  const client = useAnalysisClient();
  const params = useMemo(() => parseParams(search), [search]);
  const shown = useFamilyShown();
  useRememberSelection(params);
  const refB = search.b ?? DEFAULT_B;

  const [corpora, setCorpora] = useState<CorpusManifest[]>([]);
  const [, setCorporaLoaded] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);

  useEffect(() => {
    client
      .listCorpora()
      .then((list) => {
        setCorpora(list);
        setCorporaLoaded(true);
      })
      .catch(() => {
        setCorpora([]);
        setCorporaLoaded(true);
      });
  }, [client]);

  const custom = useCollection('layouts');
  const variants = useCollection('variants');
  const storage = useStorage();
  const a = useLayout(params.layoutRef);
  const b = useLayout(refB);
  const lastPair = useRef<[string, string] | null>(null);
  useEffect(() => {
    if (!a.compiled || !b.compiled || a.ref !== params.layoutRef || b.ref !== refB) return;
    if (lastPair.current?.[0] === a.ref && lastPair.current[1] === b.ref) return;
    lastPair.current = [a.ref, b.ref];
    const kind = (ref: string) =>
      BUNDLED_IDS.some((id) => id === ref)
        ? 'bundled'
        : isCommunityRef(ref)
          ? 'community'
          : 'custom';
    const aType = kind(a.ref),
      bType = kind(b.ref);
    track('comparison_opened', {
      aType,
      bType,
      aPublicId: aType === 'bundled' ? a.ref : '',
      bPublicId: bType === 'bundled' ? b.ref : '',
    });
  }, [a, b, params.layoutRef, refB]);
  // Both sides are typed without the same features, as the Library ranks them. Each board draws
  // the keys as written and the combos as typed, as Analyze's does; the heat lands on the keys it
  // was measured on either way.
  const typedA = useTypedLayout(a.compiled, params.without);
  const typedB = useTypedLayout(b.compiled, params.without);
  // What each side can write of the languages it is for, as its Library card shows them.
  const languagesA = useMemo(() => (a.compiled ? layoutLanguages(a.compiled) : []), [a.compiled]);
  const languagesB = useMemo(() => (b.compiled ? layoutLanguages(b.compiled) : []), [b.compiled]);
  const settings = useAnalysisSettings(settingsOf(params));
  /** The settings to analyze on: none until the rule set is read, nor when it will not open. */
  const ready = settings.settings;

  // Each side as written, on the same settings: the engine types both without the same features.
  const requestA: AnalyzeRequest | null = useMemo(
    () => (a.layout && ready ? { layout: toCanonicalJson(a.layout), settings: ready } : null),
    [a.layout, ready],
  );
  const requestB: AnalyzeRequest | null = useMemo(
    () => (b.layout && ready ? { layout: toCanonicalJson(b.layout), settings: ready } : null),
    [b.layout, ready],
  );

  const analysisA = useAnalysis(requestA);
  const analysisB = useAnalysis(requestB);
  const error = a.error ?? b.error ?? settings.error ?? analysisA.error ?? analysisB.error;

  // Each on its own letters: a side that lacks one is not rated, and the other is.
  const corpusLanguage = textLanguage(settings.linked, corpora);
  const ratedA = useRated(analysisA.report, typedA, corpusLanguage);
  const ratedB = useRated(analysisB.report, typedB, corpusLanguage);
  const gapsA = useMemo(() => gapsOf(typedA, corpusLanguage), [typedA, corpusLanguage]);
  const gapsB = useMemo(() => gapsOf(typedB, corpusLanguage), [typedB, corpusLanguage]);

  // Both boards are coloured on one scale, the busiest key of either layout on any layer, so the
  // same colour is the same amount on both. The scale is of the two, so neither is coloured until
  // both are scored, or one never will be.
  const settingsFailed = settings.status === 'failed';
  const heatA = heatSource(a, requestA, analysisA, settingsFailed);
  const heatB = heatSource(b, requestB, analysisB, settingsFailed);
  const heatSettled = heatA !== undefined && heatB !== undefined;
  const heatTop = useMemo(
    () => Math.max(0, ...[heatA, heatB].map((s) => (s ? heatPeak(s, params.heat) : 0))),
    [heatA, heatB, params.heat],
  );
  // Both are rated on one rule set, so a rule it lacks is lacking on both.
  const heatFallback = [heatA, heatB].some(
    (s) => s && effectiveHeat(s, params.heat) !== params.heat,
  );
  /**
   * Where Effort's and SFB's badges lead: the ruler of the rule set both sides are rated on. Not
   * while the numbers shown are of other rules than the link now names, as after a switch of rule
   * set until both sides have been made again.
   */
  const ratedOn = analysisA.answered?.settings.rules;
  const ruler = rulerShown(
    settings.linked.rules,
    ratedOn === analysisB.answered?.settings.rules ? ratedOn : null,
    ready?.rules,
  );

  const setParams = useCallback(
    (overrides: Partial<Params> & { b?: string; layerA?: number; layerB?: number }) => {
      const currentSearch = router.state.location.search as RawSearch;
      const currentParams = parseParams(currentSearch);
      const currentB = currentSearch.b ?? DEFAULT_B;
      const { b: nextB, layerA: nextLayerA, layerB: nextLayerB, ...rest } = overrides;
      const next: RawSearch = {
        ...toSearch(currentParams, { ...rest, layer: 0 }),
        b: nextB ?? currentB,
      };
      const selectedA = nextLayerA ?? parsedLayer(currentSearch.layerA);
      const selectedB = nextLayerB ?? parsedLayer(currentSearch.layerB);
      if (selectedA > 0) next.layerA = String(selectedA);
      if (selectedB > 0) next.layerB = String(selectedB);
      writeSearch(navigate, 'compare', next, {
        replace: true,
        // The same view, written again: the page stays where it was scrolled to.
        resetScroll: false,
        refused: () =>
          toast.error(
            'This change would make the shared comparison URL too long. Shorten the layout description; the current comparison is unchanged.',
          ),
      });
    },
    [navigate, router],
  );

  const chooseLayout = useCallback(
    (key: 'layout' | 'b', ref: string) => {
      setParams(key === 'layout' ? { layoutRef: ref, layerA: 0 } : { b: ref, layerB: 0 });
    },
    [setParams],
  );

  const rows = useMemo(
    () =>
      ratedA.report && ratedB.report
        ? compareRows(
            ratedA.report.results,
            ratedB.report.results,
            ratedA.missing.length === 0 && ratedB.missing.length === 0,
          )
        : [],
    [ratedA, ratedB],
  );

  /** Hovering a row shows where that metric lands on both boards. */
  const highlightFor = (report: ReportDTO | null): number[] => {
    if (!report || !hovered) return [];
    const rule = report.results.find((r) => r.id === hovered);
    const keys = rule?.items[0]?.keys ?? [];
    return expandPositions(report, keys);
  };

  /**
   * Whether Layout B is drawn before Layout A. It is the order of the two cards and nothing more: A
   * and B stay with their layouts, so the address, Share and Export are the same either way.
   */
  const [swapped, setSwapped] = useState(false);
  const swap = () => {
    stayScrolled();
    setSwapped((was) => !was);
  };
  const wide = useMediaQuery(WIDE);
  /** On a phone a finger swaps them too, either way, as there are only two. */
  const swipe = useSwipe(swap, { ignores: notForSwap });

  const nameA = a.layout?.name ?? params.layoutRef;
  const nameB = b.layout?.name ?? refB;
  // A layout carried whole that is a custom one or a variant here, as saved, is picked as that one;
  // with changes not saved there, it is its own entry, so the saved one can be picked against it.
  const pickedA =
    a.ref === params.layoutRef && a.storedId && !a.unsaved
      ? storedRef(a.storedId)
      : params.layoutRef;
  const pickedB = b.ref === refB && b.storedId && !b.unsaved ? storedRef(b.storedId) : refB;

  /**
   * The image of both layouts, while its dialog is open, made of what is on show when it is asked
   * for. It needs both sides opened and scored: the one scale the boards are coloured on is of
   * the two, and an image with one side plain would be read as that layout having no heat.
   */
  const [sharing, setSharing] = useState<ShareImage | null>(null);
  const scoredA = heatSettled && heatA ? ratedA.report : null;
  const scoredB = heatSettled && heatB ? ratedB.report : null;
  const exportBlocked =
    a.compiled && b.compiled && scoredA && scoredB && a.layout && b.layout
      ? null
      : error
        ? 'Available once both layouts open and are scored'
        : 'Available once both layouts are scored';
  const exportImage = () => {
    if (!(a.layout && b.layout && a.compiled && b.compiled && scoredA && scoredB)) return;
    // The edits this tab sent along from Analyze are this user's; a link someone else made is not.
    const madeHere = (ref: string) => tabDrafts().originOf(ref) !== undefined;
    setSharing({
      ...compareImage(
        {
          layout: a.layout,
          compiled: a.compiled,
          typed: typedA ?? a.compiled,
          report: scoredA,
          lacks: ratedA.missing,
          unsaved: unsavedVersion(a, madeHere),
          combos: true,
        },
        {
          layout: b.layout,
          compiled: b.compiled,
          typed: typedB ?? b.compiled,
          report: scoredB,
          lacks: ratedB.missing,
          unsaved: unsavedVersion(b, madeHere),
          combos: true,
        },
        params.heat,
        heatTop,
        settingsSummary(settings, corpora),
      ),
      // Asked for now, with the layouts and layers the image shows, and kept with it.
      link: freezeLink(shareLink),
    });
  };

  // Each board's chosen layer is in the URL, independently, so reload and sharing restore both.
  const requestedLayerA = parsedLayer(search.layerA);
  const requestedLayerB = parsedLayer(search.layerB);
  const layerA = a.compiled && requestedLayerA >= a.compiled.layers.length ? 0 : requestedLayerA;
  const layerB = b.compiled && requestedLayerB >= b.compiled.layers.length ? 0 : requestedLayerB;
  const shareState = useRef({ a, b, layerA, layerB, storage });
  shareState.current = { a, b, layerA, layerB, storage };
  const setLayerA = useCallback((layer: number) => setParams({ layerA: layer }), [setParams]);
  const setLayerB = useCallback((layer: number) => setParams({ layerB: layer }), [setParams]);

  /**
   * What Share offers, from the two layouts loaded now and the layer each shows: A before B, each
   * on its own layer, and nothing of the texts, the rules or the analysis. Both sides are captured
   * before anything is encoded, so a pick made meanwhile cannot replace one midway.
   */
  const shareLink = async (): Promise<ShareOffer | null> => {
    const revision = shareRevision.current;
    const current = () =>
      revision === shareRevision.current &&
      shareState.current.a === a &&
      shareState.current.b === b &&
      shareState.current.layerA === layerA &&
      shareState.current.layerB === layerB &&
      shareState.current.storage === storage;
    const catalog = await publishedCatalog();
    if (!current()) return null;
    if (a.ref === params.layoutRef && a.error) throw new Error(`Layout A: ${a.error}`);
    if (b.ref === refB && b.error) throw new Error(`Layout B: ${b.error}`);
    const [layoutARef, layoutBRef] = await Promise.all([
      capturedLayoutRef(params.layoutRef, a),
      capturedLayoutRef(refB, b),
    ]);
    if (!layoutARef || !layoutBRef || !a.layout || !b.layout)
      throw new Error('Wait for both layouts to finish loading before sharing.');
    const offer = await captureShareOffer(
      {
        route: 'compare',
        a: { ref: layoutARef, layer: layerA },
        b: { ref: layoutBRef, layer: layerB },
      },
      catalog,
    );
    return current() ? offer : null;
  };

  // The Legend's lists, for each side that is open, on the layer it shows: a layer past the end,
  // for a moment after the layout changes, is its base.
  const legends: LegendEntry[] = [
    { side: 'A', name: nameA, compiled: a.compiled, chosen: layerA },
    { side: 'B', name: nameB, compiled: b.compiled, chosen: layerB },
  ].flatMap(({ side, name, compiled, chosen }) =>
    compiled
      ? [
          {
            title: `${side}: ${name}`,
            compiled,
            layer: chosen < compiled.layers.length ? chosen : 0,
          },
        ]
      : [],
  );

  const sides = [
    ['A', nameA, a.compiled, typedA, ratedA, heatA, heatB, layerA, setLayerA],
    ['B', nameB, b.compiled, typedB, ratedB, heatB, heatA, layerB, setLayerB],
  ] as const;

  return (
    <div className="space-y-4">
      <h1 className="sr-only">Compare</h1>

      <div
        id="compare-toolbar"
        className="lb-toolbar card bg-base-100 border border-base-300 p-3 flex flex-row flex-wrap items-end gap-3"
      >
        <label className="form-control">
          <span className="label-text text-xs">Layout A</span>
          <select
            aria-label="Layout A"
            className="select select-sm select-bordered min-w-44"
            value={pickedA}
            onChange={(e) => chooseLayout('layout', e.target.value)}
          >
            <LayoutOptions
              custom={custom.entries}
              variants={variants.entries}
              current={pickedA}
              currentName={nameA}
            />
          </select>
        </label>

        <label className="form-control">
          <span className="label-text text-xs">Layout B</span>
          <select
            aria-label="Layout B"
            className="select select-sm select-bordered min-w-44"
            value={pickedB}
            onChange={(e) => chooseLayout('b', e.target.value)}
          >
            <LayoutOptions
              custom={custom.entries}
              variants={variants.entries}
              current={pickedB}
              currentName={nameB}
            />
          </select>
        </label>

        {/* On a phone Settings and the two Analyze links share a row, so the gear sits beside them.
            Wider, the row is no box of its own: Settings and the links are items of the bar, each
            wrapping onto a line of its own when the bar is too narrow for them, so neither is drawn
            over the other. */}
        <div className="lb-wide flex min-w-0 items-center gap-1 sm:contents">
          {/* Never narrower than the button and a word of the summary: it wraps, not overflows. */}
          <div className="min-w-0 sm:min-w-min sm:flex-1">
            {/* As Analyze's: the gear on a phone, as the Library's, and its name wider. */}
            <SettingsDialog summary={settingsSummary(settings, corpora)} bar={BAR_SETTINGS}>
              <div className="lb-toolbar flex flex-row flex-wrap items-end gap-3">
                <SettingsFields
                  params={params}
                  onChange={setParams}
                  corpora={corpora}
                  verb="Compare"
                  afterCounts={
                    <SampleSelect
                      value={params.sample}
                      onChange={(sample) => setParams({ sample })}
                    />
                  }
                />
              </div>
            </SettingsDialog>
          </div>

          {/* Each opens in Analyze on the text, rules and switches compared on. */}
          <div className="flex gap-1 max-sm:flex-1 sm:gap-2">
            <AnalyzeDestination
              search={toSearch(params, { layoutRef: params.layoutRef, layer: layerA })}
              className="btn btn-sm btn-outline max-sm:flex-1 max-sm:px-1"
            >
              Analyze A
            </AnalyzeDestination>
            <AnalyzeDestination
              search={toSearch(params, { layoutRef: refB, layer: layerB })}
              className="btn btn-sm btn-outline max-sm:flex-1 max-sm:px-1"
            >
              Analyze B
            </AnalyzeDestination>
            <ShareButton createTarget={shareLink} />
          </div>
        </div>
      </div>

      {sharing && <ShareImageDialog image={sharing} onClose={() => setSharing(null)} />}

      {params.without.length > 0 && (
        <div className="alert text-sm py-2" role="status">
          <span>Both layouts typed without {featureList(params.without)}.</span>
          <button
            type="button"
            className="btn btn-xs whitespace-nowrap"
            onClick={() => setParams({ without: [] })}
          >
            Use every feature
          </button>
        </div>
      )}

      {error && <ErrorAlert message={error} />}

      <Collapsible
        id="compare.layouts"
        title="Layouts"
        // The Legend is a popup of both sides' lists, read one against the other, its button at the
        // right of the heading, where the row has room: no row of its own under each board.
        extra={<LegendButton className="ml-auto" legends={legends} />}
      >
        {/* What both boards' colours measure, and what they mean, above the two of them. */}
        <div className="space-y-1 mb-3">
          <div className="flex flex-wrap items-center gap-2">
            <HeatSelect
              id="compare-heat"
              value={params.heat}
              onChange={(heat) => setParams({ heat })}
            />
            <HelpLink help={HELP.heat} />
            {wide && <SwapButton className="ml-auto" swapped={swapped} onClick={swap} />}
            <ExportImageButton
              className={wide ? '' : 'ml-auto'}
              blocked={exportBlocked}
              onClick={exportImage}
              what="both layouts’ boards"
            />
          </div>
          <div className="flex items-center gap-2">
            {/* The scale is of both only while neither side has failed. */}
            <HeatLegend
              mode={params.heat}
              fallback={heatFallback}
              both={heatA !== null && heatB !== null}
            />
            {/* Under Export on a phone, and at least 24px high, which Export is not with a mouse. */}
            {!wide && <SwapButton className="ml-auto min-h-6" swapped={swapped} onClick={swap} />}
          </div>
        </div>
        <div
          className={`grid gap-4 md:grid-cols-2 ${wide ? '' : 'lb-swipe-swaps'}`}
          {...(wide ? {} : swipe)}
        >
          {(swapped ? [...sides].reverse() : sides).map(
            ([side, name, compiled, typed, { report, missing }, heat, other, chosen, setLayer]) => {
              // A layer past the end, for a moment after the layout changes, is its base.
              const layer = compiled && chosen < compiled.layers.length ? chosen : 0;
              const scored = heatSettled && heat ? heat : null;
              const colours = scored ? heatMap(scored, params.heat, layer, heatTop) : undefined;
              // What is really drawn: a rule set without the rule the mode asks for draws usage.
              const drawn = heat ? HEAT_LABELS[effectiveHeat(heat, params.heat)] : undefined;
              return (
                <section key={side} className="card bg-base-100 border border-base-300 min-w-0">
                  <div className="card-body gap-3 p-4">
                    <h2 className="font-semibold text-sm">
                      {side}: {name}
                    </h2>
                    {compiled && (
                      <div className="min-w-0">
                        <PreviewBoard
                          id={`kb-${side}`}
                          // The list of numbered keys is the Legend, a popup over the page.
                          legend={false}
                          // The keys as written and the combos as typed, as Analyze draws them.
                          compiled={compiled}
                          typed={typed}
                          layer={layer}
                          onLayer={setLayer}
                          highlight={highlightFor(report)}
                          label={`Layers of ${side}`}
                          heat={colours}
                          heatName={colours ? drawn : undefined}
                          // Room for it from the start: the arrows stay put when the score comes in.
                          layerShare={scored ? layerShare(scored, layer) : null}
                          // Why the board is plain, right under it.
                          note={
                            <HeatNote
                              pending={!heatSettled && heat !== null}
                              failed={heat === null}
                              bare={colours !== undefined && Object.keys(colours).length === 0}
                              drawn={drawn}
                              // A scale of its own where the other side failed.
                              both={other !== null}
                            />
                          }
                        />
                      </div>
                    )}
                    <Collapsible id="compare.summary" title="Summary">
                      <div className="flex flex-col gap-3">
                        {/* A chip puts both sides on its language's text: they are compared on one. */}
                        <LanguageChips
                          coverage={side === 'A' ? languagesA : languagesB}
                          text={params}
                          onText={(corpus) => setParams({ corpus, corpus2: null })}
                        />
                        {report ? (
                          <>
                            <NotRated missing={missing} />
                            <SummaryStrip results={report.results} ruler={ruler} />
                            <LanguageGaps languages={side === 'A' ? gapsA : gapsB} />
                          </>
                        ) : settings.status === 'failed' ? null : (
                          <div className="flex items-center gap-2 py-4">
                            <span className="loading loading-dots loading-xs" />
                            <span className="text-sm opacity-70">analyzing…</span>
                          </div>
                        )}
                      </div>
                    </Collapsible>
                  </div>
                </section>
              );
            },
          )}
        </div>
      </Collapsible>

      {rows.length > 0 && (
        <Collapsible id="compare.metrics" title="Metric comparison">
          <div className="space-y-2">
            <FamilyFilter numbers={rows} />
            <section
              className="card bg-base-100 border border-base-300 overflow-x-auto"
              // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be reachable by keyboard.
              tabIndex={0}
              aria-label="Metric comparison"
            >
              <table className="table table-sm table-zebra">
                <thead>
                  <tr>
                    <th>Metric</th>
                    <th className="text-right">{nameA}</th>
                    <th className="text-right">{nameB}</th>
                    <th className="text-right">Δ (B − A)</th>
                    <th>Better</th>
                  </tr>
                </thead>
                <tbody>
                  {rows
                    .filter((row) => shown(row.family))
                    .map((row) => (
                      <tr
                        key={row.id}
                        onMouseEnter={() => setHovered(row.id)}
                        onMouseLeave={() => setHovered(null)}
                        onFocus={() => setHovered(row.id)}
                        onBlur={() => setHovered(null)}
                      >
                        <td>
                          <div className="font-medium">{row.label}</div>
                          <div className="text-[10px] uppercase tracking-wide opacity-60">
                            {row.family}
                          </div>
                        </td>
                        <td className="text-right font-mono tabular-nums">
                          {formatValue(row.a.value, row.unit)}{' '}
                          <BandBadge
                            band={row.a.band}
                            ruler={isHeadline(row.id) ? ruler : undefined}
                          />
                        </td>
                        <td className="text-right font-mono tabular-nums">
                          {row.b ? formatValue(row.b.value, row.unit) : '–'}{' '}
                          {row.b && (
                            <BandBadge
                              band={row.b.band}
                              ruler={isHeadline(row.id) ? ruler : undefined}
                            />
                          )}
                        </td>
                        <td
                          className={`text-right font-mono tabular-nums ${
                            row.winner === 'b' ? 'lb-better' : row.winner === 'a' ? 'lb-worse' : ''
                          }`}
                        >
                          {row.delta === null
                            ? '–'
                            : `${row.delta > 0 ? '+' : ''}${row.delta.toFixed(2)}`}
                        </td>
                        <td>
                          {row.winner === 'tie' ? (
                            <span className="opacity-40">–</span>
                          ) : (
                            <span
                              // A badge is one line tall; a name that wrapped would spill out of it.
                              className={`badge badge-sm whitespace-nowrap ${row.winner === 'b' ? 'badge-primary' : ''}`}
                            >
                              {row.winner === 'a' ? nameA : nameB}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </section>
          </div>
        </Collapsible>
      )}
    </div>
  );
}

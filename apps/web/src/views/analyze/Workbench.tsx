import {
  type AnalysisSettings,
  BUNDLED_LAYOUTS,
  type CompiledLayout,
  type CorpusManifest,
  coverLanguage,
  documentMissing,
  type LanguageCoverage,
  type Layout,
  languagesToJudge,
  layoutLanguageCoverage,
  nameTaken,
  producibleSymbols,
  type RuleItem,
  type RuleSet,
  sameName,
  toCanonicalJson,
  unreachableThumbSymbols,
  withAddedLanguages,
} from '@layerbench/core';
import { type useNavigate, useRouter } from '@tanstack/react-router';
import {
  memo,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { track } from '../../analytics/client.js';
import { proposeChange } from '../../auth/github-session.js';
import { readCommunityOnce, useCommunity } from '../../community/community.js';
import { Board } from '../../components/Board.js';
import { Collapsible } from '../../components/Collapsible.js';
import { ErrorAlert } from '../../components/ErrorAlert.js';
import { FamilyFilter, METRIC_FAMILIES, useFamilyShown } from '../../components/FamilyFilter.js';
import { featureList } from '../../components/FeatureSwitches.js';
import { describeKeys } from '../../components/format.js';
import { HeatSelect } from '../../components/HeatSelect.js';
import { HelpLink } from '../../components/HelpLink.js';
import { comboPlace, type KeyboardHandle, typingCombos } from '../../components/Keyboard.js';
import { type KeyItemSelection, KeyStats } from '../../components/KeyStats.js';
import { LanguageChips } from '../../components/LanguageChips.js';
import { LegendButton } from '../../components/LegendDialog.js';
import { MetricCard, SummaryStrip } from '../../components/Metrics.js';
import { NameDialog, type TakenLayout } from '../../components/NameDialog.js';
import { PairBreakdown } from '../../components/PairBreakdown.js';
import { Tabs, tabId, tabPanelId } from '../../components/Tabs.js';
import { customRef } from '../../custom/ref.js';
import { freeCopyName, type SaveOptions } from '../../custom/save-new.js';
import type { useAnalysisClient } from '../../engine/client-context.js';
import { expandPositions, heatMap, layerShare } from '../../engine/heat.js';
import { pressShares } from '../../engine/key-numbers.js';
import { measureLanguagesOf } from '../../engine/measure-languages.js';
import type { AnalyzeRequest, ExplainDTO, ProducerDTO, ReportDTO } from '../../engine/protocol.js';
import { useAnalysis } from '../../engine/use-analysis.js';
import { useKeyStats } from '../../engine/use-key-stats.js';
import { ExportImageButton } from '../../export/ExportImageButton.js';
import { type ShareImage, ShareImageDialog } from '../../export/ShareImageDialog.js';
import { analyzeImage } from '../../export/share-image.js';
import { HELP, type HelpTopic, rulerShown } from '../../guide/help.js';
import type { LayoutSource } from '../../layout-session/open.js';
import type { OpenSession } from '../../layout-session/use-layout-session.js';
import {
  followProposal,
  forgetProposal,
  proposalOf,
  recordProposal,
} from '../../proposals/proposals.js';
import { libraryLayoutNamed } from '../../proposals/target.js';
import { useProposalUrl } from '../../proposals/use-proposal.js';
import { freezeLink } from '../../sharing/link-choice.js';
import { toast } from '../../state/toasts.js';
import { saveDestination } from '../../storage/composite.js';
import { useCollection, useStorage } from '../../storage/use-storage.js';
import { addressTooLong } from '../../url/address-budget.js';
import {
  DEFAULT_PARAMS,
  type Params,
  parseParams,
  type RawSearch,
  toSearch,
} from '../../url/params.js';
import { publishedCatalog } from '../../url/published-catalog.js';
import { captureShareOffer, type ShareOffer } from '../../url/share-offer.js';
import { ComboInspector } from '../edit/inspector/ComboInspector.js';
import { KeyHint, KeyInspector } from '../edit/inspector/KeyInspector.js';
import {
  BehaviorsPanel,
  CombosPanel,
  ConfigurationPanel,
  ExportPanel,
  LayersPanel,
  PathsPanel,
} from '../edit/panels.js';
import { editReducer, type Panel, refusalShownIn, selectionOf } from '../edit/reducer.js';
import { charLabel, missingKeys, spoken } from '../edit/tray.js';
import { initialUndoState, type UndoAction, undoable } from '../edit/undo.js';
import { settingsSummary } from '../SettingsDialog.js';
import { textLanguage, textName } from '../text-of.js';
import type { AnalysisSettingsState } from '../useAnalysisSettings.js';
import { useTypedLayout } from '../useLayout.js';
import { itemLayer } from './item-layer.js';
import { LayoutBar } from './LayoutBar.js';
import { MissingKeysTray } from './MissingKeysTray.js';
import { type CopyName, ProposeDialog, type ProposeOutcome } from './ProposeDialog.js';
import { playFrames } from './playback.js';
import { SubmitDialog } from './SubmitDialog.js';

/** Built once: a reducer rebuilt on every render would reset the editor's history. */
const undoableEditReducer = undoable(editReducer);

/** How long each press of a played word stays lit, and the rest before it plays again. */
/** How long Submit waits for the community layouts to be read before it goes by the ones it has. */
const COMMUNITY_WAIT_MS = 2500;
const PLAY_STEP_MS = 750;
const PLAY_REST_MS = 1200;

/** Each panel, and the part of the guide its "?" leads to. */
const PANELS: [Panel, string, HelpTopic][] = [
  ['board', 'Board', HELP.panels],
  ['layers', 'Layers', HELP.layers],
  ['combos', 'Combos', HELP.panels],
  ['behaviors', 'Special Behaviors', HELP.panels],
  ['paths', 'Typing paths', HELP.panels],
  ['configuration', 'Configuration', HELP.panels],
  ['export', 'Export', HELP.exporting],
];
const PANEL_TABS = PANELS.map(([id, label]) => ({ id, label }));

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

export interface WorkbenchProps {
  /** The layout session, open: the layout as opened, and what is done with it. */
  session: OpenSession;
  params: Params;
  setParams: (overrides: Partial<Params>) => Promise<boolean>;
  /** What the layout is analyzed on, the rule set read. */
  /** What the numbers are made on, as far as their rule set is read. */
  settings: AnalysisSettingsState;
  corpora: CorpusManifest[];
  client: ReturnType<typeof useAnalysisClient>;
  navigate: ReturnType<typeof useNavigate>;
}

/**
 * Analyze, with the layout open for editing: the board, the selected key's editor, its numbers
 * above the summary, the panels, and every number of the analysis, which follows each edit. A swap
 * shows an estimate at once, re-scored from the tables already typed, until the layout as edited is
 * typed afresh.
 */
export function Workbench({
  session,
  params,
  setParams,
  settings,
  corpora,
  client,
  navigate,
}: WorkbenchProps) {
  const router = useRouter();
  const historyRevision = useRef(0);
  const layerHistoryRevision = useRef(0);
  const [layerHistory, setLayerHistory] = useState(0);
  useEffect(() => {
    const signature = (search: RawSearch) =>
      JSON.stringify(
        toSearch(parseParams(search), {
          layoutRef: DEFAULT_PARAMS.layoutRef,
          layer: DEFAULT_PARAMS.layer,
        }),
      );
    let previous = signature(router.state.location.search as RawSearch);
    const unsubscribe = router.history.subscribe(({ action }) => {
      const next = signature(router.state.location.search as RawSearch);
      if (action.type !== 'REPLACE') setLayerHistory(++layerHistoryRevision.current);
      if (action.type !== 'REPLACE' || previous !== next) historyRevision.current += 1;
      previous = next;
    });
    return () => {
      historyRevision.current += 1;
      unsubscribe();
    };
  }, [router]);
  const [state, dispatch] = useReducer(undoableEditReducer, null, () => {
    const start = initialUndoState(session.layout, session.compiled, params.layer);
    // A draft this tab made, or a custom layout's link with edits not saved in it, is still
    // unsaved: the layout stored, if any, is not this one yet.
    return session.startsUnsaved ? { ...start, dirty: true, saved: null } : start;
  });
  const editorState = useRef(state);
  const layerRevision = useRef(0);
  if (editorState.current.layer !== state.layer) layerRevision.current += 1;
  editorState.current = state;
  const send = useCallback(
    (action: UndoAction) => {
      if (
        (action.type === 'edit' && action.edit.kind === 'removeLayer') ||
        action.type === 'undo' ||
        action.type === 'redo'
      ) {
        const current = editorState.current;
        const next = undoableEditReducer(current, action);
        const search = router.state.location.search as RawSearch;
        const params = parseParams(search);
        // If the edit removes the layer named in the address, retaining the accepted selection
        // is no longer possible. Keep the layout and its history if the replacement cannot fit.
        if (
          next.layout !== current.layout &&
          params.layer >= next.compiled.layers.length &&
          addressTooLong('analyze', toSearch(params, { layer: next.layer }), window.location.origin)
        ) {
          toast.error('This layer change would make the URL too long. Choose a smaller layout.');
          return;
        }
      }
      dispatch(action);
    },
    [router],
  );
  const keyboard = useRef<KeyboardHandle>(null);
  /** What to tell a screen reader: a key's changed legend is not announced on its own. */
  const [message, setMessage] = useState('');
  // What an edit did, told once it is known: what landed, or why it was refused. A layer removed
  // says how to get it back.
  useEffect(() => {
    const last = state.lastEdit;
    if (!last) return;
    if (last.status === 'refused') {
      // The alert above the board is read out on its own; the reason beside a panel's text is not.
      if (refusalShownIn(last.edit) !== 'error') setMessage(last.message);
      return;
    }
    if (last.say) setMessage(last.say);
    const { edit } = last;
    if (edit.kind === 'removeLayer') {
      const name = last.before.layers.find((l) => l.id === edit.layer)?.name ?? edit.layer;
      toast.info(`Removed ${name} — Undo brings it back`);
    }
  }, [state.lastEdit]);

  /** The custom layouts, for the picker; read again after each save. */
  const customLayouts = useCollection('layouts');
  const storage = useStorage();
  /** The change proposed from this layout, while its pull request is open: tagged in the bar. */
  const {
    url: proposalUrl,
    merged: proposalMerged,
    refresh: refreshProposals,
  } = useProposalUrl(session.storedId);

  // ------------------------------------------------------------------ what is analyzed

  // The board shows the layout as it is written; the numbers are for it as typed, without the
  // features the switches leave out, and so are the heat, the playback and the explanations.
  const typedCompiled = useTypedLayout(state.compiled, settings.linked.without);
  /** The settings to analyze on: none until the rule set is read, nor when it will not open. */
  const ready = settings.settings;

  // The layout as written: the engine types it without the features the settings leave out, and
  // mixes a second corpus in itself.
  const request: AnalyzeRequest | null = useMemo(
    () => (ready ? { layout: toCanonicalJson(state.layout), settings: ready } : null),
    [state.layout, ready],
  );

  const analysis = useAnalysis(request);
  const { report, progress } = analysis;
  // Waiting for the rule set is part of analyzing, and a rule set that will not open is why not.
  const loading = analysis.loading || settings.status === 'reading';
  const analysisError = settings.error ?? analysis.error;

  /** The last report that landed, and the layout and settings it was made on. */
  const [landed, setLanded] = useState<{
    report: ReportDTO;
    layout: Layout;
    settings: AnalysisSettings | null;
  } | null>(null);
  const readyNow = useRef(ready);
  readyNow.current = ready;
  const layoutNow = useRef(state.layout);
  layoutNow.current = state.layout;
  useEffect(() => {
    // A report lands only for the request still standing, so it is of the layout now on screen.
    if (report && !report.provisional) {
      setLanded({ report, layout: layoutNow.current, settings: readyNow.current });
    }
  }, [report]);

  // A swap changes which key types which symbol, nothing else, so the tables already typed can be
  // re-scored in milliseconds — as long as they are of the layout the swap was made on.
  const [estimate, setEstimate] = useState<{
    report: ReportDTO;
    layout: Layout;
    settings: AnalysisSettings;
  } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new edit can ask for an estimate; a report landing later must not
  useEffect(() => {
    const last = state.lastEdit;
    // Re-scoring exchanges two keys of one layer: a swap across layers waits for the analysis.
    if (last?.status !== 'landed' || last.edit.kind !== 'swap' || last.edit.toLayer) return;
    if (!landed || landed.layout !== last.before || landed.settings !== ready) return;
    const swap = last.edit;
    const layerIdx = state.compiled.layerIndex.get(swap.layer);
    const posA = state.compiled.keyIndex.get(swap.from);
    const posB = state.compiled.keyIndex.get(swap.to);
    if (layerIdx === undefined || posA === undefined || posB === undefined || !ready) return;
    let cancelled = false;
    const layout = state.layout;
    client
      .relabel({
        baseKey: landed.report.key,
        layout: toCanonicalJson(layout),
        layerIdx,
        posA,
        posB,
        settings: ready,
      })
      .then((dto) => {
        if (!cancelled && dto) setEstimate({ report: dto, layout, settings: ready });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [state.lastEdit]);

  // Of this layout, on these settings: one made on rules changed since is the last there was.
  const current = landed !== null && landed.layout === state.layout && landed.settings === ready;
  const provisional = !current && estimate !== null && estimate.layout === state.layout;
  /**
   * What the numbers show: the analysis of this layout, an estimate of it, or the last there was.
   * None while a custom rule set is read, or when it will not open: the set before's would stand in.
   */
  const shown =
    settings.status !== 'read'
      ? null
      : provisional && estimate
        ? estimate.report
        : (landed?.report ?? report);
  const stale = shown !== null && !current && !provisional;
  /**
   * Where the badges of Effort and SFB lead. Not while the numbers shown, the last analysis or an
   * estimate made from it, were rated on other rules than the link now names: they are on a ruler
   * the link no longer names. An edit of the layout leaves the rules, and so the link, alone.
   */
  const shownRules = provisional && estimate ? estimate.settings.rules : landed?.settings?.rules;
  const ruler = rulerShown(settings.linked.rules, shownRules, ready?.rules);

  // ------------------------------------------------------------------ the link

  // The link carries the layout as it is: the session is told each change, and writes a draft of
  // unsaved edits a moment after the last one, or the layout's clean reference once nothing is.
  const { edited } = session;
  const editedLayout = useRef(state.layout);
  const pairedLayer = useRef<{ layout: Layout; layer: number } | null>(null);
  const localLayer = useRef<{ layout: Layout; id: string; history: number } | null>(null);
  const publishedLayerCount = useRef(session.layout.layers.length);
  /**
   * The layout last known to match what the URL names. A plain layer index only means the same
   * layer there while the layer at that index has not moved since: the count alone misses a
   * reorder, which leaves the count the written index is checked against unchanged.
   */
  const publishedLayout = useRef<Layout | null>(session.layout);
  useEffect(() => {
    const changed = editedLayout.current !== state.layout;
    editedLayout.current = state.layout;
    const published = () => {
      publishedLayerCount.current = state.compiled.layers.length;
      publishedLayout.current = state.layout;
    };
    const resolveLayer = (previousLayer: number) => {
      const local = localLayer.current;
      const id =
        local?.layout === state.layout && local.history === layerHistoryRevision.current
          ? local.id
          : publishedLayout.current?.layers[previousLayer]?.id;
      const layer = state.layout.layers.findIndex((layer) => layer.id === id);
      return layer < 0 ? undefined : layer;
    };
    if (!state.dirty) {
      pairedLayer.current = null;
      localLayer.current = null;
      published();
    }
    if (
      state.dirty &&
      changed &&
      (pairedLayer.current ||
        !publishedLayout.current ||
        params.layer !== state.layer ||
        publishedLayerCount.current !== state.compiled.layers.length)
    ) {
      const pair = { layout: state.layout, layer: state.layer };
      const history = layerHistoryRevision.current;
      pairedLayer.current = pair;
      edited(state.layout, true, {
        published,
        resolveLayer,
        selection: {
          layer: state.layer,
          count: state.compiled.layers.length,
          current: () => pairedLayer.current === pair && history === layerHistoryRevision.current,
          settled(layer) {
            const current = editorState.current;
            if (pairedLayer.current !== pair) return;
            pairedLayer.current = null;
            if (current.layout !== pair.layout || current.layer !== pair.layer) return;
            if (layer !== pair.layer) {
              const visible = Math.min(layer, current.compiled.layers.length - 1);
              if (visible !== layer) {
                localLayer.current = {
                  layout: current.layout,
                  id: current.layout.layers[visible].id,
                  history: layerHistoryRevision.current,
                };
              }
              send({ type: 'selectLayer', layer: visible });
            }
          },
        },
      });
    } else if (
      !pairedLayer.current &&
      (changed || !state.dirty || state.layout === session.layout)
    ) {
      edited(state.layout, state.dirty, state.dirty ? { published, resolveLayer } : undefined);
    }
  }, [
    edited,
    params.layer,
    send,
    session.layout,
    state.compiled.layers.length,
    state.dirty,
    state.layer,
    state.layout,
  ]);

  // On a phone the tabs and the board fill the screen, so the editor of a key just selected opens
  // below it: bring it into view, as little as it takes. Undo and Redo bring the selection of a
  // snapshot back with its layout, and leave the page where it is: a tap on one in the Summary
  // is no wish to be taken down to the editor.
  const restoresSeen = useRef(state.restores);
  useEffect(() => {
    const restored = restoresSeen.current !== state.restores;
    restoresSeen.current = state.restores;
    if (state.selected === null || restored || window.innerWidth >= 1024) return;
    document
      .querySelector('.lb-edit-inspector')
      ?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [state.selected, state.restores]);

  // Where a move, a combo's keys or a character is put down, and where a word or a combo is shown,
  // is the board, which the page can be scrolled past: a phone's screen is filled by the editor
  // under it, a desk's by whatever was being read. A control that hands its next step to the board
  // asks for it, the whole board area (the keys, the layers, the tray and the hint that says what
  // is armed, not the legend, key numbers and summary under them in the same card), brought into
  // view as little as it takes, clear of the sticky header (the area's scroll margin). A count, not
  // a flag, so asking again, after scrolling away, scrolls again; the scroll waits for the render,
  // so the hint that says what is armed is in the area's height.
  // After the editor's own scroll above, so that where both ask, the board wins.
  const [boardAsked, setBoardAsked] = useState(0);
  const revealBoard = useCallback(() => setBoardAsked((n) => n + 1), []);
  const boardArea = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const area = boardArea.current;
    if (boardAsked === 0 || !area) return;
    const margin = Number.parseFloat(getComputedStyle(area).scrollMarginTop) || 0;
    // An area taller than the screen cannot be shown whole: its top, with the keys, comes first.
    const tooTall = area.getBoundingClientRect().height + margin > window.innerHeight;
    area.scrollIntoView({
      block: tooTall ? 'start' : 'nearest',
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }, [boardAsked]);

  // The URL opens on a layer, but browser history can change it without an editor action. Restore
  // that selection into the existing reducer (which keeps layout undo history), and write editor
  // selections back only when the URL itself did not just change.
  const urlLayout = useRef(params.layoutRef);
  const urlLayer = useRef(params.layer);
  const seenLayerHistory = useRef(layerHistory);
  useEffect(() => {
    const fromHistory = seenLayerHistory.current !== layerHistory;
    seenLayerHistory.current = layerHistory;
    const previousLayout = urlLayout.current;
    urlLayout.current = params.layoutRef;
    if (
      state.dirty &&
      previousLayout.startsWith('inline:') &&
      !params.layoutRef.startsWith('inline:')
    ) {
      // A fallback names the saved document again. Its layer selection does not apply to the
      // draft on the board, and later selections stay local until a draft publishes.
      publishedLayout.current = null;
      urlLayer.current = params.layer;
      return;
    }
    if (urlLayer.current !== params.layer || fromHistory) {
      urlLayer.current = params.layer;
      pairedLayer.current = null;
      localLayer.current = null;
      const id = publishedLayout.current?.layers[params.layer]?.id;
      const mapped = state.layout.layers.findIndex((layer) => layer.id === id);
      const layer = mapped < 0 ? Math.min(params.layer, state.compiled.layers.length - 1) : mapped;
      if (
        layer !== params.layer &&
        (id !== undefined || params.layer < publishedLayerCount.current)
      ) {
        localLayer.current = {
          layout: state.layout,
          id: state.layout.layers[layer].id,
          history: layerHistoryRevision.current,
        };
      }
      if (layer !== state.layer) send({ type: 'selectLayer', layer });
      if (layer !== params.layer && !localLayer.current) setParams({ layer });
      return;
    }
    if (
      params.layer !== state.layer &&
      publishedLayout.current &&
      !pairedLayer.current &&
      !(
        localLayer.current?.layout === state.layout &&
        localLayer.current.id === state.layout.layers[state.layer].id
      )
    ) {
      const requested = state.layer;
      void setParams({ layer: requested }).then((accepted) => {
        const current = editorState.current;
        if (!accepted && current.layout === state.layout && current.layer === requested) {
          send({
            type: 'selectLayer',
            layer: Math.min(urlLayer.current, current.compiled.layers.length - 1),
          });
        }
      });
    }
  }, [
    layerHistory,
    params.layer,
    params.layoutRef,
    send,
    setParams,
    state.compiled.layers.length,
    state.dirty,
    state.layer,
    state.layout,
  ]);

  // An unsaved layout is easy to lose by closing the tab.
  useEffect(() => {
    if (!state.dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [state.dirty]);

  /**
   * Save the layout, under `name` when one was asked for: a copy's, or another than one taken.
   * Where another custom layout has the name, Save asks again, to overwrite that one or to rename
   * this.
   */
  const store = useCallback(
    // `storedAs`: the custom layout this is, where Save has just found it is one the session did not
    // know of, and `session.storedId` has not caught up with yet.
    async (name?: string, opts: SaveOptions = {}, storedAs: string | null = session.storedId) => {
      const from = state.layout;
      // The same name again is the layout as it is, so once saved it is clean.
      const layout = name === undefined || name === from.name ? from : { ...from, name };
      const saved = await session.save(layout, opts);
      if (!saved.ok) {
        if (saved.reason === 'name-taken') {
          setCopyNamed(layout.name);
          // An overwrite refused is of a name kept twice, in the gists and in this browser: only
          // another name gets past it.
          setNaming({ taken: saved.taken, overwrite: opts.overwrite === undefined });
          void customLayouts.refresh();
          return;
        }
        track('operation_failed', { operation: 'save', category: 'other' });
        toast.error(
          saved.reason === 'conflict'
            ? 'Someone else changed this layout; reload and try again'
            : `Save failed: ${saved.error}`,
        );
        return;
      }
      track('layout_saved', {
        destination: saveDestination(storage),
      });
      // The layout takes the name asked for only once it is saved under it.
      send(
        layout.name === from.name ? { type: 'saved', layout } : { type: 'savedAs', from, layout },
      );
      setCopyNamed(null);
      void customLayouts.refresh();
      if (saved.leftBehind) {
        toast.error(
          `Saved ${layout.name}; its copy under the old name was not removed and is still in the Library`,
        );
      } else toast.info(`Saved ${layout.name}`);
      // Saved under another id than it was stored by, as a new custom layout or over another one: a
      // proposal kept under that id is not this layout's, and goes.
      if (saved.id !== storedAs && (await forgetProposal(storage, saved.id).catch(() => false)))
        refreshProposals();
      // A change proposed from this layout follows it: its pull request, while open, gets this
      // version, under the name proposed.
      const followed =
        storedAs === null
          ? null
          : await followProposal(storage, storedAs, saved.id, (proposal) =>
              proposeChange(
                proposal.target,
                toCanonicalJson({ ...layout, id: proposal.target.id, name: proposal.name }),
              ),
            ).catch(() => null);
      // The proposal moved with a rename, or was sent again, settled or refused: the tag reads it.
      if (followed && followed.kind !== 'none') refreshProposals();
      if (followed?.kind === 'sent') {
        const to = followed.proposal.name;
        if (followed.outcome.kind === 'sent')
          toast.info(`Your proposed change to ${to} has this version`);
        else toast.error(`Your proposed change to ${to} was not updated`);
      } else if (followed?.kind === 'refused') {
        toast.error(
          `Your change to ${followed.proposal.name} was not proposed: ${followed.reason}; this copy stays in your layouts`,
        );
      } else if (followed?.kind === 'done') {
        const to = followed.proposal.name;
        toast.info(
          followed.state === 'merged'
            ? `Your change to ${to} was accepted; this copy stays in your layouts`
            : `Your change to ${to} was declined; this copy stays in your layouts`,
        );
      }
    },
    [
      state.layout,
      session.save,
      session.storedId,
      customLayouts.refresh,
      refreshProposals,
      storage,
      send,
    ],
  );

  // Save on a bundled or community layout asks first: propose the change, or save a copy. The
  // layout it was is kept for the dialog, as saving makes it a custom layout of its own. Submit on a
  // custom layout that goes by the name of one the Library has asks to propose it too, `own`.
  const [choosing, setChoosing] = useState<{ source: LayoutSource; own: boolean } | null>(null);
  const propose = useCallback(
    async (copy?: CopyName): Promise<ProposeOutcome> => {
      const source = choosing?.source;
      const layout = state.layout;
      if (!source) return { kind: 'failed', error: 'this layout is not one of the Library' };
      // The Library never lists two layouts under one name, so CI would refuse it.
      if (
        source.kind === 'bundled' &&
        BUNDLED_LAYOUTS.some((l) => l.id !== source.id && l.name === layout.name)
      ) {
        return {
          kind: 'refused',
          reason: `another layout that comes with the app is called ${layout.name}`,
        };
      }
      // What the Library has is signed: the sign-in server refuses a layout that names no author.
      if (documentMissing(layout).includes('author')) {
        return { kind: 'refused', reason: 'it names no author; give it one in Settings first' };
      }
      // The copy goes by the layout's name, or by another where a custom layout has that one; the
      // pull request proposes the layout's.
      const named = copy && copy.name !== layout.name ? { ...layout, name: copy.name } : layout;
      const saved = await session.save(named, copy?.overwrite ? { overwrite: copy.overwrite } : {});
      if (!saved.ok) {
        return saved.reason === 'name-taken'
          ? { kind: 'name-taken', taken: saved.taken }
          : { kind: 'unsaved', error: saved.error };
      }
      send(
        named === layout
          ? { type: 'saved', layout }
          : { type: 'savedAs', from: layout, layout: named },
      );
      void customLayouts.refresh();
      // Kept before it is sent, so a send that fails is tried again by the copy's next save. The
      // pull request already open for this layout stays its own until the server answers, as a
      // layout proposed again from Submit holds one.
      const open = await proposalOf(storage, saved.id).catch(() => null);
      const sameTarget = open?.target.kind === source.kind && open.target.id === source.id;
      const proposed = { name: layout.name, target: source, url: sameTarget ? open.url : null };
      await recordProposal(storage, saved.id, proposed);
      const sent = await proposeChange(source, toCanonicalJson({ ...layout, id: source.id }));
      if (sent.kind === 'refused') {
        // What the sign-in server refuses it would refuse again, with no pull request open: the copy
        // is a layout of one's own. One that is open stays followed.
        if (proposed.url === null) await forgetProposal(storage, saved.id).catch(() => false);
        refreshProposals();
        return { kind: 'refused', reason: `${sent.reason}. Your copy is saved among your layouts` };
      }
      if (sent.kind === 'sent') {
        await recordProposal(storage, saved.id, { ...proposed, url: sent.url });
        void customLayouts.refresh();
      }
      refreshProposals();
      return sent;
    },
    [choosing, session.save, state.layout, storage, customLayouts.refresh, refreshProposals, send],
  );

  // A layout that is none of the custom layouts here, bundled or carried in a link whose id names
  // none of them, is not the user's to overwrite: its first save makes a copy, and asks what to call
  // it. Later saves are of the copy, and ask nothing, unless the layout was renamed to another custom
  // layout's name. One carried in a link whose id names a custom layout here saves over that one,
  // and so does one whose id names a custom layout that storage had not yet when the link opened
  // (signed out, the account not read yet): Save looks again before it asks, as signing in does.
  const [naming, setNaming] = useState<{ taken: TakenLayout | null; overwrite: boolean } | null>(
    null,
  );
  /** The name given for a copy whose save failed, offered again on the next try. */
  const [copyNamed, setCopyNamed] = useState<string | null>(null);
  // The session may find, while a copy's name is being asked for, that this layout is a custom layout
  // of the user's after all (signing in brought the storage that has it). Confirming then would
  // rename the custom layout and move it, so the dialog goes. Only on that change: a dialog asking
  // for another name of a layout already saved stays.
  const wasStored = useRef(session.storedId !== null);
  useEffect(() => {
    const stored = session.storedId !== null;
    if (stored && !wasStored.current) {
      setNaming(null);
      setCopyNamed(null);
    }
    wasStored.current = stored;
  }, [session.storedId]);
  const copyName = useMemo(
    () =>
      freeCopyName(state.layout.name, [
        ...BUNDLED_LAYOUTS.map((l) => l.name),
        ...customLayouts.entries.map((e) => e.name),
      ]),
    [state.layout.name, customLayouts.entries],
  );
  /** Whether Save makes a copy: of a layout that is none of the custom layouts here. */
  const copying = session.storedId === null;
  const save = useCallback(() => {
    void (async () => {
      // A layout opened before storage could answer may be a custom layout of the user's after all:
      // look again before taking it for one of its own and asking for a copy's name.
      const id = session.storedId ?? (session.source === null ? await session.recognize() : null);
      if (id !== null) void store(undefined, {}, id);
      else if (session.source) setChoosing({ source: session.source, own: false });
      else setNaming({ taken: null, overwrite: true });
    })();
  }, [session.storedId, session.source, session.recognize, store]);

  // Save as copy saves the layout as the editor shows it as a new custom layout, under a name asked
  // for, and opens that one. The layout it was made from is left alone.
  const [duplicating, setDuplicating] = useState<{
    name: string;
    taken: TakenLayout | null;
  } | null>(null);
  /** The name given for a duplicate that could not be saved, offered again on the next try. */
  const [duplicateNamed, setDuplicateNamed] = useState<string | null>(null);
  const duplicate = useCallback(
    async (name: string) => {
      const result = await session.duplicate({ ...state.layout, name });
      if (!result.ok) {
        if (result.reason === 'name-taken') {
          // Storage has a layout by the name that the list this page read did not: ask again.
          setDuplicating({ name, taken: result.taken });
          void customLayouts.refresh();
        } else {
          setDuplicateNamed(name);
          track('operation_failed', { operation: 'save', category: 'other' });
          toast.error(`Save as copy failed: ${result.error}`);
        }
        return;
      }
      track('layout_created', { template: 'copy' });
      track('layout_saved', {
        destination: saveDestination(storage),
      });
      setDuplicateNamed(null);
      // The duplicate was opened in this Workbench's place, so all that is left to do is to say so.
      void customLayouts.refresh();
      toast.info(`Saved ${name}`);
    },
    [session.duplicate, state.layout, customLayouts.refresh, storage],
  );

  // Submit proposes the custom layout under the id it is stored by, which names its file. Where the
  // Library has a layout by the layout's name, a new one would be refused, and what is left is a
  // change to propose again: a closed one leaves its copy as one's own layout, and Save sends nothing.
  const [submitting, setSubmitting] = useState(false);
  const submit = useCallback(async () => {
    // A bundled layout is known at once; the community's are read first, for as long as it takes
    // to be sure they are not slow to come, and the ones last read stand in after that.
    let source = libraryLayoutNamed(state.layout.name, []);
    if (!source) {
      await Promise.race([
        readCommunityOnce().catch(() => {}),
        new Promise((wait) => setTimeout(wait, COMMUNITY_WAIT_MS)),
      ]);
      source = libraryLayoutNamed(state.layout.name, useCommunity.getState().layouts);
    }
    if (source) setChoosing({ source, own: true });
    else setSubmitting(true);
  }, [state.layout.name]);
  const submitted = useMemo(
    () => (session.storedId === null ? null : { ...state.layout, id: session.storedId }),
    [state.layout, session.storedId],
  );

  /**
   * Cancel: the layout as it was opened or last saved, in one step that Undo takes back, so it does
   * not ask. A draft brought back from the link has no such state, and no Cancel.
   */
  const discard = () => {
    const action = { type: 'discard' } as const;
    const next = undoableEditReducer(state, action);
    if (next === state || !session.restoreClean(next.layout, next.layer)) return;
    send(action);
    toast.info('Discarded the changes — Undo brings them back');
  };

  const pick = (ref: string) => {
    if (state.dirty && !window.confirm(`Leave ${state.layout.name}? Its unsaved changes are lost.`))
      return;
    void session.open(ref);
  };

  const compare = async () => {
    const opening = session.opening;
    const history = historyRevision.current;
    const snapshot = await session.linkSnapshot(opening);
    if (!snapshot || !session.isCurrentOpening(opening) || historyRevision.current !== history)
      return;
    const { ref, tooLarge } = snapshot;
    const layer = editorState.current.layer;
    const next = toSearch(params, { layoutRef: ref, layer });
    const { layer: _layer, ...compareSearch } = next;
    const destination: RawSearch = {
      ...compareSearch,
      b: 'qwerty',
      ...(layer > 0 && { layerA: String(layer) }),
    };
    if (tooLarge || addressTooLong('compare', destination, window.location.origin)) {
      const localRef =
        !editorState.current.dirty && session.storedId !== null
          ? customRef(session.storedId)
          : session.localSnapshot(opening);
      if (localRef === null) {
        toast.error(
          tooLarge
            ? [
                'This layout is too large to open in Compare (2 MB limit).',
                'Shorten its description or remove content; Analyze is unchanged.',
              ].join(' ')
            : [
                'This layout is too large to open in Compare. Shorten it or save a smaller',
                'layout first; Analyze is unchanged.',
              ].join(' '),
        );
        return;
      }
      const localOnly: RawSearch = { ...destination, layout: localRef };
      if (addressTooLong('compare', localOnly, window.location.origin)) {
        toast.error(
          [
            'This comparison is too long to open, even with the saved layout reference.',
            'Shorten the layout description; Analyze is unchanged.',
          ].join(' '),
        );
        return;
      }
      toast.info(
        tooLarge
          ? [
              'Compare is open on this device only. The layout snapshot exceeds the 2 MB limit;',
              'shorten the layout to share it.',
            ].join(' ')
          : [
              'Compare is open on this device only because the layout snapshot would make its',
              'URL too long. Shorten the layout to share it.',
            ].join(' '),
      );
      navigate({ to: '/compare', search: localOnly as never });
      return;
    }
    navigate({
      to: '/compare',
      search: destination as never,
    });
  };

  /**
   * What Share offers, from the layout in the editor now and the layer on show, and nothing else:
   * neither the address bar, nor the texts and rules loaded, nor an analysis. An edit made a moment
   * ago is in it, written out before it is read.
   *
   * It is read at the call, before anything is awaited: the opening, the address, the layout and the
   * layer then. Anything that moves while it is written leaves it with no link, never with one for
   * another view. An image asks for it at its click, so its link is the view it shows.
   */
  const shareLink = async (): Promise<ShareOffer | null> => {
    const opening = session.opening;
    const captured = editorState.current;
    const history = historyRevision.current;
    const layer = layerRevision.current;
    const currentLayout = () =>
      session.isCurrentOpening(opening) &&
      historyRevision.current === history &&
      layerRevision.current === layer &&
      editorState.current.layout === captured.layout &&
      editorState.current.layer === captured.layer;
    const catalog = await publishedCatalog();
    if (!currentLayout()) return null;
    const snapshot = await session.linkSnapshot(opening);
    if (snapshot === null || !currentLayout()) return null;
    if (snapshot.tooLarge)
      throw new Error(
        'This layout exceeds the 2 MB limit. Shorten its description or remove some content, then share again.',
      );
    const offer = await captureShareOffer(
      { route: 'analyze', a: { ref: snapshot.ref, layer: captured.layer } },
      catalog,
    );
    return currentLayout() ? offer : null;
  };

  // ------------------------------------------------------------------ outlines and playback

  const [outline, setOutline] = useState<number[]>([]);
  const [arcs, setArcs] = useState<[number, number][]>([]);
  const [selectedRule, setSelectedRule] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<number | null>(null);
  /** A pair ending on a layer key, opened to show what that key was pressed for. */
  const [pressedFor, setPressedFor] = useState<{ rule: string; item: RuleItem } | null>(null);
  const [showCombos, setShowCombos] = useState(true);

  /**
   * The image of the layout, while its dialog is open: made of the numbers on show as they were
   * when it was asked for. Only numbers of this layout on these settings are shown in one
   * (`current`): an edit's estimate, or the analysis before it, is not what the layout is.
   */
  const [sharing, setSharing] = useState<ShareImage | null>(null);
  const exportBlocked =
    shown === null
      ? 'Available once the layout is scored'
      : current
        ? null
        : 'Available once the analysis has caught up with your edits';
  const exportImage = () => {
    if (!shown || !current) return;
    setSharing({
      ...analyzeImage(
        {
          layout: state.layout,
          compiled: state.compiled,
          typed: typedCompiled,
          report: shown,
          // Unsaved edits are this tab's, made by whoever shares the image.
          unsaved: state.dirty,
          combos: showCombos,
        },
        params.heat,
        settingsSummary(settings, corpora),
      ),
      // Asked for now, with the layout and layer the image shows, and kept with it.
      link: freezeLink(shareLink),
    });
  };

  const clearOutline = useCallback(() => {
    setOutline([]);
    setArcs([]);
    setSelectedItem(null);
  }, []);
  // An edit moves keys: what was outlined may no longer be where it was drawn.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only an edit clears it
  useEffect(() => {
    clearOutline();
    setPressedFor(null);
  }, [state.layout]);

  const outlineItem = useCallback(
    (item: RuleItem) => {
      if (!shown) return;
      setOutline(expandPositions(shown, item.keys));
      setArcs(item.keys.slice(0, -1).map((p, i) => [p, item.keys[i + 1]] as [number, number]));
    },
    [shown],
  );

  const [explainText, setExplainText] = useState('');
  const [explain, setExplain] = useState<{ text: string; dto: ExplainDTO } | null>(null);
  /** Which press of the explained word the board shows; `frame` past the last one is the rest. */
  const [play, setPlay] = useState<{ frame: number; playing: boolean } | null>(null);

  // Re-run the explanation whenever the text or the way it would be typed changes.
  useEffect(() => {
    let cancelled = false;
    if (explainText.trim() === '' || !ready) {
      setExplain(null);
      setPlay(null);
      return;
    }
    const timer = setTimeout(() => {
      client
        .explain(toCanonicalJson(state.layout), explainText, ready)
        .then((dto) => {
          if (!cancelled) setExplain({ text: explainText, dto });
        })
        .catch(() => {
          if (!cancelled) setExplain(null);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [client, state.layout, explainText, ready]);

  const frames = useMemo(
    () => (explain ? playFrames(explain.dto.steps, typedCompiled) : []),
    [explain, typedCompiled],
  );
  // A new word starts from its first press, unless motion is reduced; the same word explained
  // again — after an edit — stays where it was, on a press that still exists.
  const playedText = useRef<string | null>(null);
  useEffect(() => {
    if (!explain || frames.length === 0) {
      setPlay(null);
      playedText.current = null;
      return;
    }
    if (playedText.current !== explain.text) {
      playedText.current = explain.text;
      setPlay({ frame: 0, playing: !prefersReducedMotion() });
      // The board plays the word now; whatever was outlined gives way to it.
      clearOutline();
    } else {
      setPlay((p) => p && { ...p, frame: Math.min(p.frame, frames.length) });
    }
  }, [explain, frames, clearOutline]);
  // One press after another, slowly enough to follow, then a rest, and round again.
  useEffect(() => {
    if (!play?.playing || frames.length === 0) return;
    const resting = play.frame >= frames.length;
    const timer = setTimeout(
      () => setPlay((p) => p && { ...p, frame: resting ? 0 : p.frame + 1 }),
      resting ? PLAY_REST_MS : PLAY_STEP_MS,
    );
    return () => clearTimeout(timer);
  }, [play, frames]);

  const frame = play ? frames[play.frame] : undefined;
  // While a word plays the board follows it from layer to layer, resting on the one it starts on.
  const playing = play !== null && frames.length > 0;
  const boardLayer = playing ? (frame ?? frames[0]).layer : state.layer;
  const boardGesture = useRef(0);
  const selectLocalLayer = (layer: number) => {
    localLayer.current = {
      layout: state.layout,
      id: state.layout.layers[layer].id,
      history: layerHistoryRevision.current,
    };
    send({ type: 'selectLayer', layer });
  };
  /**
   * Whether the URL, as last known to name a layout matching this one, still has the same layer
   * at `layer`: writing that index as a plain number is safe only then. False past the published
   * layout's own layers (a layer added since), and false where the index now names a different
   * layer (a reorder that has not published since).
   */
  const publishedAt = (layer: number): boolean =>
    publishedLayout.current !== null &&
    publishedLayout.current.layers[layer]?.id === state.layout.layers[layer]?.id;

  /** A gesture on the board while a word plays acts on the layer the board shows, then stops it. */
  const stopPlaying = (gesture?: () => void) => {
    const request = ++boardGesture.current;
    setPlay(null);
    if (boardLayer === state.layer) {
      gesture?.();
      return;
    }
    if (pairedLayer.current) return;
    if (!publishedAt(boardLayer) || boardLayer === urlLayer.current) {
      selectLocalLayer(boardLayer);
      gesture?.();
      return;
    }
    const history = historyRevision.current;
    void setParams({ layer: boardLayer }).then((accepted) => {
      if (
        !accepted ||
        boardGesture.current !== request ||
        historyRevision.current !== history ||
        !session.isCurrentOpening(session.opening) ||
        editorState.current.layout !== state.layout ||
        parseParams(router.state.location.search as RawSearch).layer !== boardLayer
      )
        return;
      selectLocalLayer(boardLayer);
      gesture?.();
    });
  };

  /** Choosing a layer is looking at it: the word stops playing over it. */
  const selectLayer = async (layer: number, after?: () => void) => {
    const request = ++boardGesture.current;
    setPlay(null);
    if (layer !== state.layer && pairedLayer.current) return;
    // See `stopPlaying`.
    if (!publishedAt(layer) || layer === urlLayer.current) {
      selectLocalLayer(layer);
      after?.();
      return;
    }
    const history = layerHistoryRevision.current;
    if (layer !== state.layer && !(await setParams({ layer }))) return;
    if (
      boardGesture.current !== request ||
      layerHistoryRevision.current !== history ||
      !session.isCurrentOpening(session.opening) ||
      editorState.current.layout !== state.layout
    )
      return;
    selectLocalLayer(layer);
    after?.();
  };

  const heat = useMemo(
    () => (shown ? heatMap(shown, params.heat, boardLayer) : {}),
    [shown, params.heat, boardLayer],
  );
  // Each key's share of the presses, whatever the heat measures: the key's tooltip says it. Once
  // the layout or the settings are not those the report was made on (`stale`), it says so, as the
  // key's numbers do: the report's share of a position is not that of the key now there.
  const shares = useMemo(
    () => (shown ? pressShares(shown, boardLayer) : undefined),
    [shown, boardLayer],
  );
  const hasTypingCombos = typedCompiled.combos.some((c) => c.role === 'typing');
  const boardCombos = useMemo(() => {
    const all = typingCombos(typedCompiled, boardLayer, frame?.combo ?? null);
    // Hidden, a combo on the board still shows while it is the press being played.
    return showCombos ? all : all.filter((c) => c.active);
  }, [typedCompiled, boardLayer, frame, showCombos]);

  // Everything the board outlines: a key armed for a swap, the keys picked for a combo, the keys of
  // the combo open in the editor, and an outlined pair or word.
  const openCombo = state.combo === null ? undefined : state.layout.combos?.[state.combo];
  const placeOf = (typed: number) => comboPlace(state.compiled, typedCompiled, typed);
  const openBox =
    state.combo === null
      ? null
      : (boardCombos.find((c) => placeOf(c.index) === state.combo)?.index ?? null);
  // A key armed waits for its partner on any layer, but is outlined only on its own: on another,
  // its place is another key. Away from it, the hint says which layer it is on.
  const armedLayer =
    state.swapFrom === null
      ? null
      : (state.compiled.layers.find((l) => l.id === state.swapLayer) ?? null);
  const armedHere = armedLayer !== null && armedLayer.idx === boardLayer;
  const armedAway = armedLayer !== null && !armedHere ? ` on ${armedLayer.name}` : '';
  const highlighted = useMemo(() => {
    if (playing) return frame?.held ?? [];
    const ids = [
      ...(state.swapFrom && armedHere ? [state.swapFrom] : []),
      ...(state.comboPick ?? openCombo?.keys ?? []),
    ];
    const edits = ids
      .map((id) => state.compiled.keyIndex.get(id))
      .filter((p): p is number => p !== undefined);
    return [...edits, ...outline];
  }, [
    playing,
    frame,
    state.swapFrom,
    armedHere,
    state.comboPick,
    openCombo,
    state.compiled,
    outline,
  ]);

  const highlightItem = (ruleId: string, index: number) => {
    const rule = shown?.results.find((r) => r.id === ruleId);
    const item = rule?.items[index];
    if (!item) return;
    setPlay(null);
    setSelectedRule(ruleId);
    setSelectedItem(index);
    outlineItem(item);
    // The outline is drawn on the board, which is the first tab.
    send({ type: 'setPanel', panel: 'board' });
    // The board turns to the layer the item happens on, so its keys are the ones drawn.
    const layer = itemLayer(item.layers);
    if (layer !== null && layer !== state.layer && !pairedLayer.current && publishedAt(layer))
      setParams({ layer });
    if (item.then?.length) setPressedFor({ rule: rule.label, item });
  };

  const selectMetric = (id: string) => {
    setSelectedRule(id);
    setSelectedItem(null);
    document
      .getElementById(`metric-${id}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  // ------------------------------------------------------------------ the selected key

  const selectedPos =
    state.selected !== null ? (state.compiled.keyIndex.get(state.selected) ?? null) : null;
  const keyStats = useKeyStats(shown, selectedPos, state.layer);
  const keyStatsView =
    shown && state.selected !== null ? (
      <KeyStats
        compiled={state.compiled}
        typed={typedCompiled}
        report={shown}
        keyId={state.selected}
        layer={state.layer}
        stats={keyStats.stats}
        updating={keyStats.updating || provisional || stale}
        onSelectItem={({ ruleId, item }: KeyItemSelection) => {
          outlineItem(item);
          // A pair ending on a layer key opens what that key was pressed for, as a card's does.
          if (item.then?.length) {
            const label = shown.results.find((r) => r.id === ruleId)?.label ?? ruleId;
            setPressedFor({ rule: label, item });
          }
        }}
      />
    ) : null;

  // ------------------------------------------------------------------ the rest of the editor

  const [producers, setProducers] = useState<Record<string, ProducerDTO[]>>({});
  useEffect(() => {
    if (state.panel !== 'paths') return;
    client
      .producers(toCanonicalJson(state.layout), params.caseMode)
      .then(setProducers)
      .catch(() => setProducers({}));
  }, [client, state.panel, state.layout, params.caseMode]);

  const focusKey = useCallback((keyId: string) => keyboard.current?.focusKey(keyId), []);
  // A move puts the selection away and hands focus back to the board, on the key it landed on: on
  // a phone, where the editor is under the board, that brings the board back into view too, the
  // key having had focus all along or not.
  useEffect(() => {
    if (state.boardFocus) focusKey(state.boardFocus.keyId);
  }, [state.boardFocus, focusKey]);
  /**
   * Escape in the key's editor or its numbers, while a swap or a character waits for its key: that
   * is cancelled first, the key staying selected, as Escape on the board does. Says whether it was.
   */
  const cancelWaiting = (e: ReactKeyboardEvent<Element>): boolean => {
    if (state.swapFrom === null && state.placing === null) return false;
    e.preventDefault();
    send({ type: 'cancelSwap' });
    return true;
  };
  /**
   * Measure the languages the layout performs well in and add them, one edit like any other: Undo
   * takes them back. A layout edited while it is measured is not the one measured, and is left as
   * it is.
   */
  const measureLanguages = async () => {
    const measured = state.layout;
    const verdicts = await measureLanguagesOf(client, measured);
    if (layoutNow.current !== measured) {
      throw new Error('The layout changed while its languages were measured: measure them again.');
    }
    if (verdicts.some((v) => v.kind === 'added')) {
      const languages = withAddedLanguages(measured.languages ?? [], verdicts);
      send({ type: 'edit', edit: { kind: 'setMeta', languages } });
    }
    return verdicts;
  };

  const undo = (redo: boolean) => {
    const action = { type: redo ? ('redo' as const) : ('undo' as const) };
    const next = undoableEditReducer(state, action);
    if (
      next === state ||
      (state.dirty && !next.dirty && !session.restoreClean(next.layout, next.layer))
    )
      return;
    send(action);
    setMessage(redo ? 'Redone' : 'Undone');
  };

  /** Keystrokes on a focused key: typing sets it, Enter offers it for typing, Delete clears it. */
  const onKeyShortcut = (e: ReactKeyboardEvent<SVGGElement>, keyId: string) => {
    if (e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      // One thing at a time: a swap or pick in progress, then an outline, then the editor.
      if (state.swapFrom !== null || state.placing !== null || state.comboPick !== null) {
        send({ type: 'cancelSwap' });
        send({ type: 'comboPickCancel' });
      } else if (outline.length > 0 || arcs.length > 0) clearOutline();
      else send({ type: 'deselect' });
      return;
    }
    // While keys are being picked for a combo, they are all the board is doing.
    if (state.comboPick) return;
    // With a swap or a character armed, Enter and Space pick its key like a click does.
    if ((state.swapFrom || state.placing !== null) && (e.key === 'Enter' || e.key === ' ')) return;
    // Every printable key types on the key, so arming a swap takes a modifier.
    if (e.altKey) {
      if (e.code === 'KeyS') {
        e.preventDefault();
        stopPlaying(() => {
          // The key picked is the one to swap, not where an armed character goes.
          if (state.placing !== null) send({ type: 'armChar', char: null });
          send({ type: 'keyClick', keyId });
          send({ type: 'startSwap' });
        });
      }
      return;
    }
    if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      stopPlaying(() => send({ type: 'typeOnKey', keyId, seed: null }));
      return;
    }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      // On one of several selected keys, every one of them.
      const keys = boardLayer === state.layer ? selectionOf(state) : [];
      const cleared = keys.length > 1 && keys.includes(keyId) ? keys : [keyId];
      stopPlaying(() =>
        send({
          type: 'edit',
          edit: {
            kind: 'bind',
            layer: state.layout.layers[boardLayer].id,
            keys: cleared,
            binding: { kind: 'none' },
          },
          say: cleared.length > 1 ? `${cleared.length} keys do nothing` : `${keyId} does nothing`,
        }),
      );
      return;
    }
    // Space keeps activating the key like the button it is; everything else typed on a key is
    // the start of its binding.
    if (e.key.length === 1 && e.key !== ' ') {
      e.preventDefault();
      stopPlaying(() => send({ type: 'typeOnKey', keyId, seed: e.key }));
    }
  };

  const corpusLanguage = textLanguage(settings.linked, corpora);
  // The text's languages, then those the layout says it is for.
  const layoutLanguages = state.layout.languages;
  const languageGap = useMemo(() => {
    for (const tag of languagesToJudge(corpusLanguage, layoutLanguages)) {
      const c = layoutLanguageCoverage(typedCompiled, tag);
      if (c && c.missingRequired.length > 0) return c;
    }
    return null;
  }, [typedCompiled, corpusLanguage, layoutLanguages]);
  const corpusName = textName(settings.linked, corpora);
  // What the layout cannot type, as it is now: the text's characters the last report found, the
  // letters the language needs, and what edits from the tray left without a key.
  const producible = useMemo(() => producibleSymbols(typedCompiled), [typedCompiled]);
  // The languages the layout is for, as its list has them, each a chip in the Summary; what each
  // lacks is of the layout as written, as on its Library card.
  const languageChips = useMemo(() => {
    // With every feature on, the layout typed is the layout as written: what it types is known.
    const written =
      typedCompiled === state.compiled ? producible : producibleSymbols(state.compiled);
    return (layoutLanguages ?? []).flatMap((tag) => {
      const c = coverLanguage(written, tag);
      return c ? [c] : [];
    });
  }, [typedCompiled, producible, state.compiled, layoutLanguages]);
  const unreachable = useMemo(
    () => unreachableThumbSymbols(typedCompiled, producible),
    [typedCompiled, producible],
  );
  const tray = useMemo(
    () =>
      missingKeys({
        unproducible: shown?.coverage.unproducible ?? [],
        required: languageGap?.missingRequired ?? [],
        strays: state.strays,
        producible,
        unreachable,
        reportCurrent: current || provisional,
      }),
    [shown, current, provisional, languageGap, state.strays, producible, unreachable],
  );
  /** What share of the text, typed or not, a character the layout cannot type is. */
  const share = (n: number) => {
    const missed = shown?.coverage.unproducible.reduce((s, [, c]) => s + c, 0) ?? 0;
    const all = (shown?.stats.symbols ?? 0) + missed;
    const p = all > 0 ? (n / all) * 100 : 0;
    return p > 0 && p < 0.01 ? '<0.01%' : `${p.toFixed(2)}%`;
  };
  /** A chord's step names its virtual key; the reader knows it by the keys pressed together. */
  const stepKey = (key: string) => {
    const combo = typedCompiled.combos.find((c) => typedCompiled.positions[c.pos]?.id === key);
    return combo ? combo.keys.map((k) => typedCompiled.keys[k]?.id ?? '?').join('+') : key;
  };

  // A combo or feature picked in a panel is what the board shows now: no word, no outlined n-gram.
  const showOnBoard = () => {
    setPlay(null);
    clearOutline();
    revealBoard();
  };

  const onBoard = state.panel === 'board';
  // Combos draws the board under its strip of combos, to pick a combo's keys on. Special Behaviors
  // draws it under its own, to show the key or combo picked.
  const showBoard = onBoard || state.panel === 'combos' || state.panel === 'behaviors';
  const editorPanel = (
    <div
      role="tabpanel"
      id={tabPanelId('editor', state.panel)}
      aria-labelledby={tabId('editor', state.panel)}
      className="min-w-0"
    >
      {state.panel === 'board' && (
        // Side by side at every width, so the board is in sight under them on a phone too, and as tall
        // as each other. On a phone a word being explained takes the row, its presses too wide for half.
        <div className="grid grid-cols-2 items-stretch gap-2 sm:gap-3">
          <KeyHint className={`lb-card max-sm:p-2! ${explain ? 'max-sm:hidden' : ''}`} />
          <section
            className={`lb-card max-sm:p-2! min-w-0 ${explain ? 'max-sm:col-span-2' : ''}`}
            aria-label="A word, typed"
          >
            <Collapsible id="analyze.word" title="A word, typed">
              <div className="flex flex-col gap-2 min-w-0">
                <form
                  id="explain-form"
                  className="flex items-end gap-2"
                  onSubmit={(e) => e.preventDefault()}
                >
                  <div className="form-control flex-1">
                    {/* On a phone the heading says what the field is for. */}
                    <label className="label-text text-xs max-sm:sr-only" htmlFor="explain-text">
                      How is this typed?
                    </label>
                    <input
                      id="explain-text"
                      name="text"
                      autoComplete="off"
                      placeholder="hello · don't · Keyboard"
                      className="input input-sm input-bordered w-full font-mono"
                      value={explainText}
                      onChange={(e) => setExplainText(e.target.value)}
                    />
                  </div>
                  {(outline.length > 0 || explain) && (
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => {
                        clearOutline();
                        setExplainText('');
                      }}
                    >
                      clear
                    </button>
                  )}
                </form>

                {explain && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {frames.length > 0 && (
                        <button
                          type="button"
                          className="btn btn-xs"
                          onClick={() => {
                            // Playing is watched on the board: pausing is not.
                            if (!play?.playing) revealBoard();
                            setPlay((p) =>
                              p?.playing
                                ? { ...p, playing: false }
                                : {
                                    frame: p && p.frame < frames.length ? p.frame : 0,
                                    playing: true,
                                  },
                            );
                          }}
                        >
                          {play?.playing ? '⏸ Pause' : '▶ Play'}
                        </button>
                      )}
                      <span className="font-mono text-xs opacity-70">
                        {explain.dto.presses} presses
                      </span>
                    </div>
                    {/* Each press, in order: the one lit on the board is marked, and any one can be
                      looked at on its own. */}
                    <ol className="flex flex-wrap items-center gap-1" aria-label="Presses">
                      {explain.dto.steps.map((s, i) => {
                        const at = frames.findIndex((f) => f.step === i);
                        const now = frame?.step === i;
                        return (
                          <li
                            // biome-ignore lint/suspicious/noArrayIndexKey: a key can be pressed twice in one word
                            key={`${s.key}-${i}`}
                          >
                            <button
                              type="button"
                              className={`btn btn-xs gap-1 font-mono ${now ? 'btn-primary' : 'btn-outline'} ${
                                s.wastedOneShot && !now ? 'btn-warning' : ''
                              } ${s.kind === 'hold_release' ? 'opacity-50' : ''}`}
                              title={`${stepKey(s.key)} · ${s.layer} · ${s.finger}`}
                              aria-current={now ? 'step' : undefined}
                              disabled={at < 0}
                              onClick={() => {
                                revealBoard();
                                setPlay({ frame: at, playing: false });
                              }}
                            >
                              <span className="opacity-60">{stepKey(s.key)}</span>
                              <span>{charLabel(s.symbols) || s.label}</span>
                              <span className="opacity-50">{s.layer}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                )}
              </div>
            </Collapsible>
          </section>
        </div>
      )}
      {state.panel === 'layers' && <LayersPanel state={state} send={send} />}
      {state.panel === 'configuration' && <ConfigurationPanel state={state} send={send} />}
      {state.panel === 'combos' && (
        <CombosPanel
          state={state}
          send={send}
          onShow={showOnBoard}
          onPick={revealBoard}
          onLayer={selectLayer}
        />
      )}
      {state.panel === 'behaviors' && (
        <BehaviorsPanel state={state} send={send} onShow={showOnBoard} onLayer={selectLayer} />
      )}
      {state.panel === 'paths' && <PathsPanel state={state} send={send} producers={producers} />}
      {state.panel === 'export' && <ExportPanel state={state} send={send} />}
    </div>
  );

  // The summary sits in the Board card, as the legend and the selected key's numbers do, on the
  // tabs that draw the board; on the others, which draw none, it is a card of its own.
  const summary = (
    <SummaryCard
      shown={shown}
      provisional={provisional}
      stale={stale || (loading && !provisional)}
      progress={progress}
      params={params}
      corpusName={corpusName}
      languages={languageChips}
      historyControls={
        <div className="join shrink-0 ml-auto">
          <button
            type="button"
            className="btn btn-sm btn-ghost join-item"
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
            disabled={state.past.length === 0}
            onClick={() => undo(false)}
          >
            ↶
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost join-item"
            aria-label="Redo"
            title="Redo (Ctrl+Shift+Z)"
            disabled={state.future.length === 0}
            onClick={() => undo(true)}
          >
            ↷
          </button>
        </div>
      }
      onText={(corpus) => setParams({ corpus, corpus2: null })}
      languageGap={languageGap}
      onSelect={selectMetric}
      ruler={ruler}
      failed={settings.status === 'failed'}
    />
  );

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: undo belongs to the whole view, reached from whatever inside it has focus.
    <div
      className="lb-analyze space-y-2 sm:space-y-4"
      onKeyDown={(e) => {
        if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
        const target = e.target as HTMLElement;
        // A text field has an undo stack of its own, and it should win inside itself.
        if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;
        e.preventDefault();
        undo(e.shiftKey);
      }}
    >
      <h1 className="sr-only">Analyze</h1>

      <LayoutBar
        layout={state.layout}
        dirty={state.dirty}
        saving={session.saving}
        onMeta={(meta) => send({ type: 'edit', edit: { kind: 'setMeta', ...meta } })}
        onMeasureLanguages={measureLanguages}
        onSave={save}
        onCancel={state.dirty && state.saved !== null ? discard : undefined}
        onSubmit={submitted ? () => void submit() : undefined}
        onSaveAsCopy={() => setDuplicating({ name: duplicateNamed ?? copyName, taken: null })}
        copiesOnSave={session.storedId === null}
        proposal={proposalUrl ?? undefined}
        proposalMerged={proposalMerged}
        // A custom layout is picked as itself, whatever its link carries.
        layoutRef={session.pickedRef}
        onPick={pick}
        custom={customLayouts.entries}
        corpora={corpora}
        params={params}
        settings={settings}
        onParams={setParams}
        onCompare={compare}
        onShareLink={shareLink}
        showCombos={hasTypingCombos ? { on: showCombos, onChange: setShowCombos } : undefined}
      />

      {submitting && submitted && (
        <SubmitDialog layout={submitted} dirty={state.dirty} onClose={() => setSubmitting(false)} />
      )}

      {sharing && <ShareImageDialog image={sharing} onClose={() => setSharing(null)} />}

      {choosing && (
        <ProposeDialog
          layout={state.layout}
          source={choosing.source}
          own={choosing.own}
          propose={propose}
          copyName={copyName}
          taken={(name) => nameTaken(customLayouts.entries, name, null)}
          onCopy={() => setNaming({ taken: null, overwrite: true })}
          onClose={() => setChoosing(null)}
        />
      )}

      {naming && (
        <NameDialog
          title={copying ? 'Save a copy' : 'Save under another name'}
          intro={
            copying
              ? 'Save makes a copy of this layout in your custom layouts. What should the copy be called?'
              : undefined
          }
          nameLabel={copying ? 'Name of the copy' : 'Name of the layout'}
          initialName={copyNamed ?? copyName}
          submitLabel={copying ? 'Save copy' : 'Save'}
          // The one Save heard of is taken even before the custom layouts are read again, and even
          // when this layout goes by its name too: only this browser has this one, the gists that.
          taken={(name) =>
            naming.taken && sameName(naming.taken.name, name)
              ? naming.taken
              : nameTaken(customLayouts.entries, name, session.storedId)
          }
          onSubmit={(name) => {
            setNaming(null);
            setCopyNamed(name);
            void store(name);
          }}
          onOverwrite={
            naming.overwrite
              ? (name, taken) => {
                  setNaming(null);
                  setCopyNamed(name);
                  void store(name, { overwrite: taken.id });
                }
              : undefined
          }
          onClose={() => {
            setNaming(null);
            setCopyNamed(null);
          }}
        />
      )}

      {duplicating && (
        <NameDialog
          title={`Save ${state.layout.name} as a copy`}
          // What goes into the copy is what the editor shows, so edits not saved go with it.
          intro={
            state.dirty
              ? `Saves a copy of this layout, with its unsaved changes, among your custom layouts, and opens it. ${state.layout.name} stays as it was.`
              : 'Saves a copy of this layout among your custom layouts, and opens it.'
          }
          nameLabel="Name of the copy"
          initialName={duplicating.name}
          submitLabel="Save copy"
          // Two custom layouts never share a name, and a duplicate does not take another's place.
          // The one storage just refused the name for is taken even before the list is read again.
          taken={(name) =>
            duplicating.taken && sameName(duplicating.taken.name, name)
              ? duplicating.taken
              : nameTaken(customLayouts.entries, name, null)
          }
          neverOverwrites
          onSubmit={(name) => {
            setDuplicating(null);
            void duplicate(name);
          }}
          onClose={() => {
            setDuplicating(null);
            setDuplicateNamed(null);
          }}
        />
      )}

      {params.without.length > 0 && (
        <div className="alert text-sm py-2" role="status">
          <span>Typed without {featureList(params.without)}. The keys are edited as written.</span>
          <button
            type="button"
            className="btn btn-xs whitespace-nowrap"
            onClick={() => setParams({ without: [] })}
          >
            Use every feature
          </button>
        </div>
      )}

      {state.error && <ErrorAlert message={state.error} />}
      {analysisError && <ErrorAlert message={`Could not analyze: ${analysisError}`} />}

      <section className="card bg-base-100 border border-base-300 min-w-0" aria-label="Editor">
        <div className="card-body gap-2 sm:gap-3 p-2 sm:p-3 sm:p-4 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <Tabs
              label="Editor panels"
              prefix="editor"
              className="lb-panel-tabs min-w-0 flex-1"
              tabs={PANEL_TABS}
              value={state.panel}
              onChange={(panel) => send({ type: 'setPanel', panel })}
            />
            <HelpLink help={PANELS.find(([p]) => p === state.panel)?.[2] ?? HELP.panels} />
          </div>
          <p aria-live="polite" className="sr-only">
            {state.swapFrom
              ? `${state.swapFrom}${armedAway} armed ${state.swapMode === 'copy' ? 'to copy' : 'for a swap'}`
              : state.placing !== null
                ? `${spoken(state.placing)} armed: tap a key to put it on`
                : message}
          </p>
          {editorPanel}
        </div>
      </section>

      {showBoard && (
        <div className="min-w-0">
          {/* The board's card first, with the board, the legend, the selected key's numbers and the
          summary in it; then the selected key's editor, under the card on a phone (the page is
          brought down to it) and beside it at a desk. The board scrolls with the page at every
          width. */}
          <div className={`lb-edit-grid ${state.selected ? 'lb-editing' : ''}`}>
            <div className="lb-edit-main">
              {showBoard && (
                <section
                  className="lb-edit-board card bg-base-100 border border-base-300 min-w-0"
                  aria-label="Board"
                >
                  <div className="card-body gap-2 p-3 max-sm:pt-2 sm:p-4 min-w-0">
                    <Collapsible
                      id="analyze.board"
                      title="Board"
                      // The Legend is a popup, its button at the right of the heading, where the row
                      // has room: no row of its own, folded or not, and the Heat's row as it was.
                      extra={
                        <LegendButton
                          className="ml-auto"
                          legends={[{ compiled: state.compiled, layer: boardLayer }]}
                        />
                      }
                    >
                      {/* The board first, with nothing above it; the layers centred under it, as on a
                    Library card; then Heat. */}
                      <div ref={boardArea} className="lb-board-area flex flex-col gap-2 min-w-0">
                        <Board
                          ref={keyboard}
                          id="kb-analyze"
                          compiled={state.compiled}
                          layer={boardLayer}
                          selected={state.selected}
                          alsoSelected={state.also}
                          heat={heat}
                          // The numbers on show are those of the board only when not stale: an edit can have moved or
                          // removed the layer the last analysis counted at this index.
                          layerShare={shown && !stale ? layerShare(shown, boardLayer) : null}
                          share={shares}
                          spaceCounted={shown?.globals.universe === 'with_space'}
                          shareUpdating={stale}
                          highlight={highlighted}
                          pressed={frame?.keys ?? []}
                          openCombo={openBox}
                          onComboClick={(combo) => {
                            // While keys are being picked for a combo, they are all the board is doing.
                            if (state.comboPick) return;
                            stopPlaying(() => send({ type: 'selectCombo', combo: placeOf(combo) }));
                          }}
                          arcs={playing ? [] : arcs}
                          draggable
                          onDragStart={() => setPlay((p) => p && { ...p, playing: false })}
                          onKeyClick={(keyId, how) => {
                            if (state.comboPick) {
                              send({ type: 'comboPickToggle', keyId });
                              return;
                            }
                            if (!state.swapFrom) clearOutline();
                            // A click, a tap and Space all select; the inspector is where editing
                            // happens, so a finger and a mouse reach it the same way. With Shift, or a
                            // finger rested on the key, the key joins the others selected or leaves.
                            stopPlaying(() =>
                              send(
                                how?.add
                                  ? { type: 'toggleSelect', keyId }
                                  : { type: 'keyClick', keyId },
                              ),
                            );
                          }}
                          onDropKey={(drop) =>
                            stopPlaying(() =>
                              send({
                                type: 'dropKey',
                                ...drop,
                                say: `${drop.from} ${drop.mode === 'copy' ? 'copied to' : 'swapped with'} ${drop.to}`,
                              }),
                            )
                          }
                          onKeyShortcut={onKeyShortcut}
                          onEmptyClick={() => {
                            // Picking keys for a combo is all the board is doing until it ends.
                            if (state.comboPick) return;
                            send({ type: 'deselect' });
                            // A character tapped in the tray goes down as an armed swap does.
                            if (state.placing !== null) send({ type: 'armChar', char: null });
                            clearOutline();
                          }}
                          typed={typedCompiled}
                          combos={boardCombos}
                          showApart={showCombos}
                          // The board would turn under the dialog as a word plays.
                          onApartOpen={() => stopPlaying()}
                          onApartLostFocus={() =>
                            focusKey(state.selected ?? state.compiled.keys[0]?.id ?? '')
                          }
                          onLayer={selectLayer}
                          onRename={(layer, name) =>
                            send({ type: 'edit', edit: { kind: 'renameLayer', layer, name } })
                          }
                          tools={
                            <>
                              <HeatSelect
                                id="heat"
                                value={params.heat}
                                onChange={(heat) => setParams({ heat })}
                              />
                              {loading && (
                                <span
                                  className="loading loading-spinner loading-xs"
                                  role="status"
                                  aria-label="Analyzing"
                                />
                              )}
                            </>
                          }
                          toolsEnd={
                            <ExportImageButton blocked={exportBlocked} onClick={exportImage} />
                          }
                        />

                        <MissingKeysTray
                          chars={tray}
                          placing={state.placing}
                          why={(c) =>
                            languageGap?.missingRequired.includes(c)
                              ? `${languageGap.name} needs it`
                              : 'No key types it now'
                          }
                          share={share}
                          onArm={(char) => {
                            stopPlaying();
                            send({ type: 'armChar', char });
                            // The chip already armed is put down again by a second tap.
                            if (state.placing !== char) revealBoard();
                          }}
                          onDisarm={() => send({ type: 'armChar', char: null })}
                          onDrop={({ char, to }) => {
                            stopPlaying(() =>
                              send({
                                type: 'placeChar',
                                keyId: to,
                                char,
                                say: `${spoken(char)} on ${to}`,
                              }),
                            );
                          }}
                          board={() => document.getElementById('kb-analyze')}
                        />

                        {state.placing !== null && (
                          <p className="text-xs">
                            <span className="font-mono">{charLabel(state.placing)}</span> is armed —
                            tap the key to put it on, or press Escape.{' '}
                            <button
                              type="button"
                              className="btn btn-xs btn-ghost"
                              onClick={() => send({ type: 'armChar', char: null })}
                            >
                              Cancel
                            </button>
                          </p>
                        )}

                        {state.swapFrom && (
                          <p className="text-xs">
                            <span className="font-mono">{state.swapFrom}</span>
                            {armedAway} is armed —{' '}
                            {state.swapMode === 'copy'
                              ? 'tap the key to copy it onto'
                              : 'tap the key to swap it with'}
                            , or press Escape.{' '}
                            <button
                              type="button"
                              className="btn btn-xs btn-ghost"
                              onClick={() => send({ type: 'cancelSwap' })}
                            >
                              Cancel
                            </button>
                          </p>
                        )}

                        {state.comboPick && (
                          <p className="text-xs">
                            Picking keys for a combo:{' '}
                            <span className="font-mono">
                              {state.comboPick.join('+') || 'none yet'}
                            </span>{' '}
                            — tap them on the board, then{' '}
                            {state.comboPickFor === null
                              ? 'add the combo in the Combos panel.'
                              : 'use them in the combo editor.'}
                          </p>
                        )}
                      </div>
                    </Collapsible>

                    {/* The selected key's numbers, right above the layout's: what the key adds to them. */}
                    {onBoard && keyStatsView && (
                      // Escape in the key's numbers does what it does in the editor itself.
                      <section
                        className="lb-edit-keynumbers card bg-base-100 border border-base-300 min-w-0"
                        aria-label="Key numbers"
                        onKeyDown={(e) => {
                          if (e.key !== 'Escape' || e.defaultPrevented || cancelWaiting(e)) return;
                          if (state.selected === null) return;
                          e.preventDefault();
                          const keyId = state.selected;
                          send({ type: 'deselect' });
                          focusKey(keyId);
                        }}
                      >
                        <div className="card-body gap-2 p-3 sm:p-4 min-w-0">{keyStatsView}</div>
                      </section>
                    )}

                    {summary}
                  </div>
                </section>
              )}
            </div>

            <div className="lb-edit-side">
              {showBoard && (
                <>
                  {/* biome-ignore lint/a11y/noStaticElementInteractions: Escape anywhere in the inspector
              closes it, the way it would a dialog; the controls inside handle everything else. */}
                  <div
                    className="lb-edit-inspector min-w-0 empty:hidden"
                    onKeyDown={(e) => {
                      if (e.key !== 'Escape' || e.defaultPrevented || cancelWaiting(e)) return;
                      if (state.combo !== null) {
                        e.preventDefault();
                        send({ type: 'selectCombo', combo: null });
                        return;
                      }
                      if (state.selected === null) return;
                      e.preventDefault();
                      const keyId = state.selected;
                      send({ type: 'deselect' });
                      focusKey(keyId);
                    }}
                  >
                    {state.combo !== null ? (
                      // Remounts per combo, so a half-typed field never follows the editor to another one.
                      <ComboInspector
                        key={state.combo}
                        state={state}
                        send={send}
                        combo={state.combo}
                        revealBoard={revealBoard}
                      />
                    ) : (
                      <KeyInspector
                        state={state}
                        send={send}
                        focusKey={focusKey}
                        revealBoard={revealBoard}
                      />
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {!showBoard && (
        <div className="card bg-base-100 border border-base-300 min-w-0">
          <div className="card-body gap-3 p-3 sm:p-4">{summary}</div>
        </div>
      )}

      {shown && (
        <MetricFamilies
          report={shown}
          selectedRule={selectedRule}
          selectedItem={selectedItem}
          onHighlightItem={highlightItem}
          ruleSet={shownRules ?? ready?.rules}
          ruler={ruler}
          compiled={typedCompiled}
        />
      )}

      {pressedFor && (
        <PairBreakdown
          compiled={typedCompiled}
          rule={pressedFor.rule}
          item={pressedFor.item}
          onClose={() => setPressedFor(null)}
        />
      )}
    </div>
  );
}

/**
 * The numbers up front, what they are of, the languages the layout is for (a chip puts the page on
 * a language's text, which the line above them names), and how much of the text the layout cannot
 * type: the characters themselves wait in the missing-keys tray under the board. It has no card of
 * its own: the Board card holds it, and a tab with no board puts it in one.
 */
function SummaryCard({
  shown,
  provisional,
  stale,
  progress,
  params,
  corpusName,
  languages,
  historyControls,
  onText,
  languageGap,
  onSelect,
  ruler,
  failed,
}: {
  shown: ReportDTO | null;
  provisional: boolean;
  stale: boolean;
  progress: { done: number; total: number } | null;
  params: Params;
  corpusName: string;
  /** What the layout can write of each language it is for, as its list has them. */
  languages: LanguageCoverage[];
  historyControls: ReactNode;
  /** Put the page on this corpus alone. */
  onText: (corpus: string) => void;
  languageGap: { name: string; missingRequired: string[] } | null;
  onSelect: (id: string) => void;
  /** Where the badges of Effort and SFB lead: the ruler of the rule set the numbers were rated on. */
  ruler: HelpTopic | undefined;
  /** Whether there will be no numbers to wait for: the analysis cannot be made. */
  failed: boolean;
}) {
  return (
    <section className="lb-edit-summary min-w-0" aria-label="Summary">
      <Collapsible
        id="analyze.summary"
        title="Summary"
        extra={
          <>
            <HelpLink help={HELP.headline} />
            {provisional && <span className="text-xs opacity-70">estimate after swap</span>}
            {stale && !provisional && <span className="text-xs opacity-70">updating…</span>}
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div>
            <p className="font-mono text-xs opacity-60">
              {params.universe === 'with_space' ? 'with space' : 'no space'} ·{' '}
              {params.caseMode === 'model' ? 'shift modeled' : 'case folded'} ·{' '}
              {params.sample.toLocaleString('en-US')} symbols of {corpusName}
            </p>
          </div>

          {/* A chip puts the page on its language's text. */}
          <div className="flex items-center gap-2 min-w-0">
            <LanguageChips coverage={languages} text={params} onText={onText} className="flex-1" />
            {historyControls}
          </div>

          {stale && progress && progress.total > 0 && (
            <progress
              className="progress progress-primary w-full h-1"
              value={progress.done}
              max={progress.total}
              aria-label="Analysis progress"
            />
          )}

          {shown ? (
            <>
              <SummaryStrip results={shown.results} onSelect={onSelect} ruler={ruler} />
              {shown.score.enabled && shown.score.value !== null && (
                <p className="text-sm">
                  Composite score: <span className="font-mono">{shown.score.value.toFixed(1)}</span>{' '}
                  / 100
                </p>
              )}
            </>
          ) : failed ? null : (
            <div className="flex items-center gap-3 py-6">
              <span className="loading loading-dots loading-md" />
              <p className="text-sm opacity-70 flex-1">
                Simulating {params.sample.toLocaleString('en-US')} symbols of {corpusName}…
              </p>
            </div>
          )}

          {languageGap && (
            <div
              className="alert alert-warning py-2 text-xs"
              role="note"
              aria-label="Language coverage"
            >
              <span>
                This layout cannot type {languageGap.missingRequired.length} character
                {languageGap.missingRequired.length === 1 ? '' : 's'} {languageGap.name} needs:{' '}
                <span className="font-mono">{languageGap.missingRequired.join(' ')}</span>.
              </span>
            </div>
          )}

          {shown && (
            <div className="space-y-1 text-xs">
              {shown.coverage.unproducible.length === 0 ? (
                <p>
                  <span className="badge badge-success badge-sm">
                    every character in the text can be typed
                  </span>
                </p>
              ) : (
                <>
                  <h3 className="font-semibold">
                    Cannot type {shown.coverage.unproducible.length} character
                    {shown.coverage.unproducible.length === 1 ? '' : 's'} of the text
                  </h3>
                  <p className="opacity-70">
                    Each one ends the word it is in, so the numbers leave those words out. They wait
                    in the missing-keys tray under the board, to be put on keys.
                  </p>
                </>
              )}
              {shown.coverage.softDropped.length > 0 && (
                <p className="opacity-70">
                  Punctuation skipped:{' '}
                  {shown.coverage.softDropped.map(([sym, n], i) => (
                    <span key={sym} className="font-mono">
                      {i > 0 && ' '}
                      {charLabel(sym)} ×{n.toLocaleString('en-US')}
                    </span>
                  ))}
                </p>
              )}
              <p className="font-mono opacity-60">
                {shown.stats.keystrokes.toLocaleString('en-US')} keystrokes ·{' '}
                {shown.stats.words.toLocaleString('en-US')} words · {Math.round(shown.elapsedMs)} ms
              </p>
            </div>
          )}
        </div>
      </Collapsible>
    </section>
  );
}

/** Every number, grouped by what it counts. Drawn again only when the report or selection moves. */
const MetricFamilies = memo(function MetricFamilies({
  report,
  selectedRule,
  selectedItem,
  onHighlightItem,
  ruleSet,
  ruler,
  compiled,
}: {
  report: ReportDTO;
  selectedRule: string | null;
  selectedItem: number | null;
  onHighlightItem: (ruleId: string, index: number) => void;
  /** The rule set the numbers were counted on, whose rules' sources each card cites. */
  ruleSet?: RuleSet;
  /** Where the badges of Effort and SFB lead: the ruler of the rule set the numbers were rated on. */
  ruler?: HelpTopic;
  /** The layout the report was typed on, whose keys an item's label does not name. */
  compiled: CompiledLayout;
}) {
  const shown = useFamilyShown();
  const describeItem = useCallback((item: RuleItem) => describeKeys(compiled, item), [compiled]);
  const layerNames = useMemo(() => compiled.layers.map((l) => l.name), [compiled]);
  return (
    <Collapsible id="analyze.numbers" title="Numbers" className="lb-edit-results">
      <div className="space-y-4 min-w-0">
        <FamilyFilter />
        {METRIC_FAMILIES.map(([family, title]) => {
          const results = report.results.filter((r) => r.family === family);
          if (results.length === 0 || !shown(family)) return null;
          return (
            <section key={family} className="space-y-2">
              <h2 className="text-sm uppercase tracking-wide opacity-60">{title}</h2>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {results.map((r) => (
                  <MetricCard
                    key={r.id}
                    result={r}
                    selectedItem={selectedRule === r.id ? selectedItem : null}
                    onHighlightItem={onHighlightItem}
                    ruleSet={ruleSet}
                    ruler={ruler}
                    describeItem={describeItem}
                    layerNames={layerNames}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </Collapsible>
  );
});

import {
  BUNDLED_LAYOUTS,
  type CompiledLayout,
  type CorpusManifest,
  coverLanguage,
  freeName,
  type LanguageCoverage,
  languagesToJudge,
  layoutLanguageCoverage,
  nameTaken,
  producibleSymbols,
  type RuleItem,
  type RuleResult,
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
import { communityByNow } from '../../community/by-now.js';
import { useCommunity } from '../../community/community.js';
import { Board } from '../../components/Board.js';
import { Collapsible } from '../../components/Collapsible.js';
import { ErrorAlert } from '../../components/ErrorAlert.js';
import { FamilyFilter, METRIC_FAMILIES, useFamilyShown } from '../../components/FamilyFilter.js';
import { featureList } from '../../components/FeatureSwitches.js';
import { describeKeys } from '../../components/format.js';
import { HeatSelect } from '../../components/HeatSelect.js';
import { HelpLink } from '../../components/HelpLink.js';
import { comboPlace, type KeyboardHandle, typingCombos } from '../../components/Keyboard.js';
import { KeyStats, type KeyStatsProps } from '../../components/KeyStats.js';
import { KeyStatsButton } from '../../components/KeyStatsDialog.js';
import { LanguageChips } from '../../components/LanguageChips.js';
import { LegendButton } from '../../components/LegendDialog.js';
import { MetricCard, MetricDialog } from '../../components/MetricCard.js';
import { NameDialog, type TakenLayout } from '../../components/NameDialog.js';
import { NotRated } from '../../components/NotRated.js';
import { PairBreakdown } from '../../components/PairBreakdown.js';
import { SummaryStrip } from '../../components/SummaryStrip.js';
import { OTHER_DETAILS, summaryDetails } from '../../components/summary-details.js';
import { Tabs, tabId, tabPanelId } from '../../components/Tabs.js';
import { SIDE_BY_SIDE, useMediaQuery } from '../../components/use-media-query.js';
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
import { LayerLink } from '../../layout-session/layer-link.js';
import type { LayoutSource } from '../../layout-session/open.js';
import {
  duplicateLayout,
  followSave,
  promoteVariant,
  saveLayout,
} from '../../layout-session/save-layout.js';
import type { Original } from '../../layout-session/session.js';
import type { OpenSession } from '../../layout-session/use-layout-session.js';
import {
  type CopyName,
  type ProposeOutcome,
  proposeCopy,
  sendProposal,
} from '../../proposals/propose-layout.js';
import { libraryLayoutNamed } from '../../proposals/target.js';
import { useProposalUrl } from '../../proposals/use-proposal.js';
import { freezeLink } from '../../sharing/link-choice.js';
import type { UnsavedDraft } from '../../state/draft.js';
import { useCarried } from '../../state/selection.js';
import { useSession } from '../../state/session.js';
import { toast } from '../../state/toasts.js';
import { saveDestination } from '../../storage/composite.js';
import { useCollection, useStorage } from '../../storage/use-storage.js';
import { addressTooLong } from '../../url/address-budget.js';
import { openInCompare } from '../../url/open-in-compare.js';
import {
  DEFAULT_PARAMS,
  type Params,
  parseParams,
  type RawSearch,
  toSearch,
} from '../../url/params.js';
import { publishedCatalog } from '../../url/published-catalog.js';
import { captureShareOffer, type ShareOffer } from '../../url/share-offer.js';
import { type Base, baseNow, unlistedName, useGroupedVariants } from '../../variants/base.js';
import { baseToCompare } from '../../variants/base-by-now.js';
import { baseRefOf, variantId } from '../../variants/ref.js';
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
import { useRated } from '../rated.js';
import { settingsSummary } from '../SettingsDialog.js';
import { textLanguage, textName } from '../text-of.js';
import type { AnalysisSettingsState } from '../useAnalysisSettings.js';
import { useTypedLayout } from '../useLayout.js';
import { LastChange, UndoRedo } from './EditHistory.js';
import { itemLayer } from './item-layer.js';
import { LayoutBar } from './LayoutBar.js';
import { useLastChange } from './last-change.js';
import { MissingKeysTray } from './MissingKeysTray.js';
import { ProposeDialog } from './ProposeDialog.js';
import { playFrames } from './playback.js';
import { SubmitDialog } from './SubmitDialog.js';
import { useDeleteVariant } from './use-delete-variant.js';
import { useShownReport } from './use-shown-report.js';
import { NewVariantDialog, PromoteDialog } from './VariantDialogs.js';

/** Built once: a reducer rebuilt on every render would reset the editor's history. */
const undoableEditReducer = undoable(editReducer);

/** How long each press of a played word stays lit, and the rest before it plays again. */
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
  /** Keep the unsaved layout in hand for the links back here; null once nothing is unsaved. */
  keepDraft: (draft: UnsavedDraft | null) => void;
  /** What the numbers are made on, as far as their rule set is read. */
  settings: AnalysisSettingsState;
  corpora: CorpusManifest[];
  client: ReturnType<typeof useAnalysisClient>;
  navigate: ReturnType<typeof useNavigate>;
}

/**
 * Analyze, with the layout open for editing: the board, the selected key's editor, its numbers
 * under the board (in a popup on a phone), the panels, and every number of the analysis, which
 * follows each edit. A swap shows an estimate at once, re-scored from the tables already typed,
 * until the layout as edited is typed afresh.
 */
export function Workbench({
  session,
  params,
  setParams,
  keepDraft,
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

  /** The custom layouts, and the variants, for the picker; read again after each save. */
  const customLayouts = useCollection('layouts');
  const variants = useCollection('variants');
  const community = useCommunity((s) => s.layouts);
  const storage = useStorage();
  const carried = useCarried();
  /** The variant open, by its id; null for any other layout. */
  const openVariant = session.storedId === null ? null : variantId(session.storedId);
  /** The custom layout open, by its id: a change is proposed from one, and one is submitted. */
  const openCustom = openVariant === null ? session.storedId : null;
  /** The change proposed from this layout, while its pull request is open: tagged in the bar. */
  const {
    url: proposalUrl,
    merged: proposalMerged,
    refresh: refreshProposals,
  } = useProposalUrl(openCustom);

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

  /**
   * What the numbers show: the analysis of this layout, an estimate of it after a swap, or the last
   * there was (`useShownReport`). None while a custom rule set is read, or when it will not open:
   * the set before's would stand in. Its two effects, a report landing and an edit asking for an
   * estimate, run here, before the link's below, as they did when they were written in this
   * component.
   */
  const {
    shown: counted,
    current,
    provisional,
    stale,
    rules: shownRules,
  } = useShownReport({
    read: settings.status === 'read',
    layout: state.layout,
    compiled: state.compiled,
    lastEdit: state.lastEdit,
    settings: ready,
    report,
    client,
  });
  const corpusLanguage = textLanguage(settings.linked, corpora);
  const { report: shown, missing: lettersLacked } = useRated(
    counted,
    typedCompiled,
    corpusLanguage,
    current || provisional,
  );
  /** What the last edit did to Effort and SFB, beside Undo. */
  const change = useLastChange({
    shown: counted,
    current,
    provisional,
    layout: state.layout,
    settings: ready,
  });
  /**
   * Where the badges of Effort and SFB lead. Not while the numbers shown, the last analysis or an
   * estimate made from it, were rated on other rules than the link now names: they are on a ruler
   * the link no longer names. An edit of the layout leaves the rules, and so the link, alone.
   */
  const ruler = rulerShown(settings.linked.rules, shownRules, ready?.rules);

  // ------------------------------------------------------------------ the link

  // The link carries the layout as it is: the session is told each change, and writes a draft of
  // unsaved edits a moment after the last one, or the layout's clean reference once nothing is.
  const { edited } = session;
  /**
   * The selected layer, paired with the layer the address names (`LayerLink`): which selection
   * waits for its draft, which is kept in this tab only, and which layout the address's layer index
   * was last known to match. Made once for this opening; the two effects below drive it, in this
   * order.
   */
  const layerLinkRef = useRef<LayerLink | null>(null);
  if (layerLinkRef.current === null) {
    layerLinkRef.current = new LayerLink(
      {
        editor: () => {
          const now = editorState.current;
          return {
            layout: now.layout,
            layer: now.layer,
            count: now.compiled.layers.length,
            dirty: now.dirty,
          };
        },
        history: () => layerHistoryRevision.current,
      },
      {
        edited: state.layout,
        published: session.layout,
        address: { layoutRef: params.layoutRef, layer: params.layer },
        layerHistory,
      },
    );
  }
  const layerLink = layerLinkRef.current;
  useEffect(() => {
    const step = layerLinkRef.current!.draft(
      {
        layout: state.layout,
        layer: state.layer,
        count: state.compiled.layers.length,
        dirty: state.dirty,
      },
      params.layer,
      session.layout,
      (layer) => send({ type: 'selectLayer', layer }),
    );
    if (step) edited(state.layout, step.unsaved, step.draft);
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
  // below it: bring it into view, as little as it takes. Undo and Redo leave the page where it is,
  // though one that takes away the first of several keys selected leaves the next in its place.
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
  // `layer=` is still written here, by `setParams`, not through the link port: the layer link
  // decides when, and is handed the writer.
  useEffect(() => {
    layerLinkRef.current!.followAddress(
      {
        layout: state.layout,
        layer: state.layer,
        count: state.compiled.layers.length,
        dirty: state.dirty,
      },
      { layoutRef: params.layoutRef, layer: params.layer },
      layerHistory,
      (layer) => send({ type: 'selectLayer', layer }),
      (layer) => setParams({ layer }),
    );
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

  // Leaving for another view does not ask: the links back lead to the edits. The session has the
  // reference of each as it is made, before the router has put it in the address.
  useEffect(
    () =>
      keepDraft(
        state.dirty
          ? { layoutRef: session.pickedRef, layer: state.layer, name: state.layout.name }
          : null,
      ),
    [keepDraft, state.dirty, session.pickedRef, state.layer, state.layout.name],
  );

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
      // Each step is told as it is done, in this order: the save, then the proposal followed over
      // the network (`analyze-action-order.test.tsx` pins it).
      const saved = await saveLayout({ save: session.save }, { layout: state.layout, name, opts });
      if (saved.kind !== 'saved') {
        if (saved.kind === 'name-taken') {
          setCopyNamed(saved.layout.name);
          setNaming({ taken: saved.taken, overwrite: saved.overwrite });
          void customLayouts.refresh();
          return;
        }
        track('operation_failed', { operation: 'save', category: 'other' });
        toast.error(
          saved.kind === 'conflict'
            ? 'Someone else changed this layout; reload and try again'
            : `Save failed: ${saved.error}`,
        );
        return;
      }
      const { from, layout } = saved;
      track('layout_saved', {
        destination: saveDestination(storage),
      });
      // The layout takes the name asked for only once it is saved under it.
      send(
        layout.name === from.name ? { type: 'saved', layout } : { type: 'savedAs', from, layout },
      );
      setCopyNamed(null);
      void customLayouts.refresh();
      void variants.refresh();
      if (saved.leftBehind) {
        toast.error(
          `Saved ${layout.name}; its copy under the old name was not removed and is still in the Library`,
        );
      } else toast.info(`Saved ${layout.name}`);
      const followed = await followSave(
        { storage, proposeChange, proposalsChanged: refreshProposals },
        { id: saved.id, storedAs, layout },
      );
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
      variants.refresh,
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
      const layout = state.layout;
      // The copy is saved, and the editor marked saved, before the proposal is kept and sent
      // (`analyze-action-order.test.tsx` pins the order).
      const saved = await proposeCopy(
        { save: session.save },
        { source: choosing?.source, layout, copy },
      );
      if (saved.kind !== 'saved') return saved;
      const { named } = saved;
      send(
        named === layout
          ? { type: 'saved', layout }
          : { type: 'savedAs', from: layout, layout: named },
      );
      void customLayouts.refresh();
      return sendProposal(
        {
          storage,
          proposeChange,
          layoutsChanged: () => void customLayouts.refresh(),
          proposalsChanged: refreshProposals,
        },
        { id: saved.id, source: saved.source, layout },
      );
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
      const result = await duplicateLayout(
        { duplicate: session.duplicate },
        { layout: state.layout, name },
      );
      if (result.kind !== 'saved') {
        if (result.kind === 'name-taken') {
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

  /**
   * What a new variant would be a variant of: the layout open, where it is stored somewhere, or, for
   * a variant, its own base, by its id where that is not listed. None for a layout stored nowhere.
   */
  const baseRef = baseRefOf(session);
  const base = useMemo((): Base | null => {
    if (baseRef === null) return null;
    // One not listed goes by the name in hand or, for a variant's, by its id.
    const name = session.base === null ? state.layout.name : unlistedName(baseRef);
    const listed = baseNow(baseRef, { community, custom: customLayouts.entries });
    return listed ?? { ref: baseRef, name };
  }, [baseRef, session.base, state.layout.name, community, customLayouts.entries]);
  const grouped = useGroupedVariants(variants.entries, customLayouts.entries);
  /** Its variants, whose names a new one cannot have. */
  const siblings = useMemo(
    () =>
      base ? (grouped.of.get(base.ref) ?? grouped.alone.filter((v) => v.base === base.ref)) : [],
    [grouped, base],
  );
  /** `name`, numbered while a layout listed, or one of `others`, goes by it. */
  const freeLayoutName = (name: string, others: readonly string[] = []) =>
    freeName(name, [
      ...BUNDLED_LAYOUTS.map((l) => l.name),
      ...customLayouts.entries.map((e) => e.name),
      ...others,
    ]);
  /**
   * The custom layout that has a name a new one is asked under: the one storage just refused it for
   * (`refused`), even before the list is read again, or another listed.
   */
  const takenBy = (refused: TakenLayout | null) => (name: string) =>
    refused && sameName(refused.name, name)
      ? refused
      : nameTaken(customLayouts.entries, name, null);
  const [varying, setVarying] = useState(false);
  const makeVariant = async (name: string) => {
    const made = await session.newVariant({ ...state.layout, name });
    if (!made.ok) {
      track('operation_failed', { operation: 'save', category: 'other' });
      toast.error(`New variant failed: ${made.error}`);
      return;
    }
    track('layout_saved', { destination: saveDestination(storage) });
    void variants.refresh();
    toast.info(`Saved ${name}`);
  };

  // Promote makes a custom layout of the variant as the editor shows it, under a name asked for as
  // Save as copy asks for one, and opens it.
  const [promoting, setPromoting] = useState<{
    name: string;
    remove: boolean;
    taken: TakenLayout | null;
  } | null>(null);
  const promote = async (name: string, remove: boolean) => {
    if (session.storedId === null) return;
    const made = await promoteVariant(
      { duplicate: session.duplicate, storage },
      {
        layout: state.layout,
        name,
        storedId: session.storedId,
        version: session.version,
        remove,
      },
    );
    void customLayouts.refresh();
    void variants.refresh();
    if (made.kind === 'name-taken') {
      setPromoting({ name, remove, taken: made.taken });
      return;
    }
    if (made.kind === 'failed') {
      track('operation_failed', { operation: 'save', category: 'other' });
      toast.error(`Promote failed: ${made.error}`);
      return;
    }
    track('layout_created', { template: 'copy' });
    track('layout_saved', { destination: saveDestination(storage) });
    if (made.variant === 'left') {
      toast.error(
        `Saved ${name}; the variant was not removed, and is still beside ${base?.name ?? 'its layout'}`,
      );
    } else toast.info(`Saved ${name}`);
  };

  // Delete variant opens the layout it was of, or, where that is gone, the Library.
  const askToDelete = useDeleteVariant();
  const deleteVariant = async (id: string) => {
    const { opening, base: known, version } = session;
    const deleted = await askToDelete(id, { name: state.layout.name, known, version });
    if (!deleted || !session.isCurrentOpening(opening)) return;
    if (deleted.base) await session.open(deleted.base.ref);
    else navigate({ to: '/library', search: carried() });
  };

  // Submit proposes the custom layout under the id it is stored by, which names its file. Where the
  // Library has a layout by the layout's name, a new one would be refused, and what is left is a
  // change to propose again: a closed one leaves its copy as one's own layout, and Save sends nothing.
  const [submitting, setSubmitting] = useState(false);
  const submit = useCallback(async () => {
    // A bundled layout is known at once; the community's are read first, for as long as it takes
    // to be sure they are not slow to come, and the ones last read stand in after that.
    let source = libraryLayoutNamed(state.layout.name, []);
    if (!source) source = libraryLayoutNamed(state.layout.name, await communityByNow());
    if (source) setChoosing({ source, own: true });
    else setSubmitting(true);
  }, [state.layout.name]);
  const submitted = useMemo(
    () => (openCustom === null ? null : { ...state.layout, id: openCustom }),
    [state.layout, openCustom],
  );

  /**
   * Cancel: the layout as it was opened or last saved, in one step that Undo takes back, so it does
   * not ask. A draft brought back from its link comes without that layout, which is read then.
   */
  const [cancelling, setCancelling] = useState(false);
  const discard = () => {
    const give = (original?: Original) => {
      const now = editorState.current;
      const action = { type: 'discard' as const, ...(original && { to: original.layout }) };
      const next = undoableEditReducer(now, action);
      if (next === now || !session.restoreClean(next.layout, next.layer, original)) return;
      send(action);
      toast.info('Discarded the changes — Undo brings them back');
    };
    if (state.saved !== null) {
      give();
      return;
    }
    // The bar's buttons wait for it: another Cancel would be a step of its own to undo, and a save
    // would have what is read before it given back over it.
    setCancelling(true);
    const { opening } = session;
    const { name } = state.layout;
    void session
      .original()
      .then((original) => {
        if (!session.isCurrentOpening(opening)) return;
        // Saved all the same, by a save on its way when it was pressed: there is nothing to cancel.
        if (editorState.current.saved !== null) return;
        if (original) give(original);
        else toast.error(`${name} could not be read without its changes, which are still here`);
      })
      .finally(() => setCancelling(false));
  };

  const pick = (ref: string) => {
    if (state.dirty && !window.confirm(`Leave ${state.layout.name}? Its unsaved changes are lost.`))
      return;
    void session.open(ref);
  };

  const compare = async () => {
    const opening = session.opening;
    const history = historyRevision.current;
    // Found before the link is written out, so an edit made meanwhile is in it.
    const base =
      openVariant === null
        ? null
        : await baseToCompare(storage, openVariant, {
            known: session.base,
            variants: variants.entries,
            custom: customLayouts.entries,
          });
    const snapshot = await session.linkSnapshot(opening);
    if (!snapshot || !session.isCurrentOpening(opening) || historyRevision.current !== history)
      return;
    const { ref, tooLarge } = snapshot;
    // The layer and whether the layout is saved are read after the waits above, as before.
    const handoff = openInCompare(
      {
        params,
        ref,
        tooLarge,
        layer: editorState.current.layer,
        dirty: editorState.current.dirty,
        storedId: session.storedId,
        base,
        origin: window.location.origin,
      },
      () => session.localSnapshot(opening),
    );
    if (handoff.kind !== 'open') {
      if (handoff.kind === 'refused' && handoff.why !== 'local-too-long') {
        toast.error(
          handoff.why === 'too-large'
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
      if (handoff.kind === 'refused') {
        toast.error(
          [
            'This comparison is too long to open, even with the saved layout reference.',
            'Shorten the layout description; Analyze is unchanged.',
          ].join(' '),
        );
        return;
      }
      toast.info(
        handoff.tooLarge
          ? [
              'Compare is open on this device only. The layout snapshot exceeds the 2 MB limit;',
              'shorten the layout to share it.',
            ].join(' ')
          : [
              'Compare is open on this device only because the layout snapshot would make its',
              'URL too long. Shorten the layout to share it.',
            ].join(' '),
      );
      navigate({ to: '/compare', search: handoff.search });
      return;
    }
    navigate({
      to: '/compare',
      search: handoff.search,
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
          lacks: lettersLacked,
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
    layerLink.selectLocal(state.layout, layer);
    send({ type: 'selectLayer', layer });
  };
  /**
   * Whether the URL, as last known to name a layout matching this one, still has the same layer
   * at `layer`: writing that index as a plain number is safe only then. False past the published
   * layout's own layers (a layer added since), and false where the index now names a different
   * layer (a reorder that has not published since).
   */
  const publishedAt = (layer: number): boolean => layerLink.publishedAt(state.layout, layer);

  /** A gesture on the board while a word plays acts on the layer the board shows, then stops it. */
  const stopPlaying = (gesture?: () => void) => {
    const request = ++boardGesture.current;
    setPlay(null);
    if (boardLayer === state.layer) {
      gesture?.();
      return;
    }
    if (layerLink.paired) return;
    if (!publishedAt(boardLayer) || boardLayer === layerLink.addressLayer) {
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
    if (layer !== state.layer && layerLink.paired) return;
    // See `stopPlaying`.
    if (!publishedAt(layer) || layer === layerLink.addressLayer) {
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

  /** A phone, or a tablet held upright: one column, with no room for the editor beside the board. */
  const stacked = !useMediaQuery(SIDE_BY_SIDE);
  const highlightItem = (ruleId: string, index: number) => {
    const rule = shown?.results.find((r) => r.id === ruleId);
    const item = rule?.items[index];
    if (!item) return;
    setPlay(null);
    setSelectedRule(ruleId);
    setSelectedItem(index);
    outlineItem(item);
    // The outline is drawn on the board, which in one column is the first tab's.
    if (stacked) send({ type: 'setPanel', panel: 'board' });
    // The board turns to the layer the item happens on, so its keys are the ones drawn.
    const layer = itemLayer(item.layers);
    if (layer !== null && layer !== state.layer && !layerLink.paired && publishedAt(layer))
      setParams({ layer });
    if (item.then?.length) setPressedFor({ rule: rule.label, item });
  };

  /** The item of the Summary whose metrics are open in a popup, where the page has no Numbers. */
  const [detailsOf, setDetailsOf] = useState<string | null>(null);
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
  const keyStatsOf: KeyStatsProps | null =
    shown && state.selected !== null && selectedPos !== null
      ? {
          compiled: state.compiled,
          typed: typedCompiled,
          report: shown,
          keyId: state.selected,
          layer: state.layer,
          stats: keyStats.stats,
          updating: keyStats.updating || provisional || stale,
          onSelectItem: ({ ruleId, item }) => {
            outlineItem(item);
            // A pair ending on a layer key opens what that key was pressed for, as a card's does.
            if (item.then?.length) {
              const label = shown.results.find((r) => r.id === ruleId)?.label ?? ruleId;
              setPressedFor({ rule: label, item });
            }
          },
        }
      : null;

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
    if (editorState.current.layout !== measured) {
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
  // With no room for every number under it, each item of the Summary opens its own in a popup.
  const details = useMemo(
    () => (stacked && shown ? summaryDetails(shown.results) : null),
    [stacked, shown],
  );
  const detailsOpen = detailsOf === null ? undefined : details?.get(detailsOf);
  /**
   * Bring an outline picked in a popup into view, once that has closed: nothing may stand in its way,
   * not a word being played, whose keys are drawn in its place, nor the board folded or scrolled past.
   */
  const revealOutline = () => {
    setPlay(null);
    const { collapsedGroups, toggleGroup } = useSession.getState();
    if (collapsedGroups.includes('analyze.board')) toggleGroup('analyze.board');
    revealBoard();
  };
  // At a desk the board is beside the editor on every tab. In one column, Combos draws it under its
  // strip of combos, to pick a combo's keys on, and Special Behaviors under its own, to show the key
  // or combo picked; the other tabs have none.
  const showBoard = !stacked || onBoard || state.panel === 'combos' || state.panel === 'behaviors';
  /**
   * The editor of the key, the keys or the combo selected: under the tab's panel at a desk, in the
   * card beside the board, and in the board's card on a phone, between the board and the Summary. Its
   * slot is hidden while it is empty. It
   * is drawn afresh when the window crosses from one to the other, as a tablet turned on its side
   * does: the selection and every edit made stay, and a field still being typed in starts over.
   */
  const editor = (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape anywhere in the inspector closes it, the way it would a dialog; the controls inside handle everything else.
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
        <KeyInspector state={state} send={send} focusKey={focusKey} revealBoard={revealBoard} />
      )}
    </div>
  );
  // Typed and played on the board: at a desk it is under it, on every tab. In one column it is on the
  // Board tab, over the board, where a word being explained takes the row.
  const word = (
    <section
      className={`lb-card max-sm:p-2! min-w-0 ${stacked && explain ? 'max-sm:col-span-2' : ''}`}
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
                <span className="font-mono text-xs opacity-70">{explain.dto.presses} presses</span>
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
  );
  const editorPanel = (
    <div
      role="tabpanel"
      id={tabPanelId('editor', state.panel)}
      aria-labelledby={tabId('editor', state.panel)}
      className="min-w-0 empty:hidden"
    >
      {/* At a desk the hint gives its place to the editor of what is selected. */}
      {onBoard && !stacked && state.selected === null && state.combo === null && (
        <KeyHint className="lb-card" />
      )}
      {onBoard && stacked && (
        // Side by side, so the board is in sight under them on a phone too, and as tall as each other.
        // On a phone a word being explained takes the row, its presses too wide for half.
        <div className="grid grid-cols-2 items-stretch gap-2 sm:gap-3">
          <KeyHint className={`lb-card max-sm:p-2! ${explain ? 'max-sm:hidden' : ''}`} />
          {word}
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

  // The tabs and what they hold: over the board in one column, beside it at a desk.
  const editorCard = (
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
        {!stacked && editor}
      </div>
    </section>
  );

  /** The analysis of what is on screen has not landed, nor an estimate of it. */
  const numbersBehind = stale || (loading && !provisional);
  const lastChange = {
    change,
    estimate: provisional,
    // Only once something has been edited: another text is no change, and says it is on its way.
    updating: shown !== null && numbersBehind && state.past.length + state.future.length > 0,
  };
  const undoRedo = (
    <UndoRedo canUndo={state.past.length > 0} canRedo={state.future.length > 0} onUndo={undo} />
  );
  // On a phone the Summary sits in the Board card, as the legend does, or in a card of its own on the
  // tabs that draw no board; at a desk it is under the editor, beside the board.
  const summary = (
    <SummaryCard
      // The selected key's numbers, where the page has no section for them: one key's alone.
      keyMetrics={
        stacked &&
        onBoard &&
        state.also.length === 0 &&
        keyStatsOf && (
          <KeyStatsButton
            {...keyStatsOf}
            onSelectItem={(selection) => {
              keyStatsOf.onSelectItem?.(selection);
              revealOutline();
            }}
          />
        )
      }
      shown={shown}
      provisional={provisional}
      stale={numbersBehind}
      progress={progress}
      params={params}
      corpusName={corpusName}
      languages={languageChips}
      history={stacked ? <LastChange {...lastChange} /> : null}
      historyControls={stacked ? undoRedo : null}
      onText={(corpus) => setParams({ corpus, corpus2: null })}
      languageGap={languageGap}
      lettersLacked={lettersLacked}
      onSelect={stacked ? setDetailsOf : selectMetric}
      details={details}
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
        saving={session.saving || cancelling}
        onMeta={(meta) => send({ type: 'edit', edit: { kind: 'setMeta', ...meta } })}
        onMeasureLanguages={measureLanguages}
        onSave={save}
        onCancel={
          state.dirty && (state.saved !== null || session.editsOf !== null) ? discard : undefined
        }
        onSubmit={submitted ? () => void submit() : undefined}
        onSaveAsCopy={() => setDuplicating({ name: duplicateNamed ?? copyName, taken: null })}
        onPromote={
          openVariant === null
            ? undefined
            : () =>
                setPromoting({
                  name: freeLayoutName(state.layout.name),
                  remove: false,
                  taken: null,
                })
        }
        onDeleteVariant={openVariant === null ? undefined : () => void deleteVariant(openVariant)}
        onNewVariant={base ? () => setVarying(true) : undefined}
        copiesOnSave={session.storedId === null}
        proposal={proposalUrl ?? undefined}
        proposalMerged={proposalMerged}
        // A custom layout is picked as itself, whatever its link carries.
        layoutRef={session.pickedRef}
        onPick={pick}
        custom={customLayouts.entries}
        variants={variants.entries}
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
          taken={takenBy(duplicating.taken)}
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

      {promoting && (
        <PromoteDialog
          variantName={state.layout.name}
          dirty={state.dirty}
          initialName={promoting.name}
          initialRemove={promoting.remove}
          taken={takenBy(promoting.taken)}
          onSubmit={(name, remove) => {
            setPromoting(null);
            void promote(name, remove);
          }}
          onClose={() => setPromoting(null)}
        />
      )}

      {varying && base && (
        <NewVariantDialog
          baseName={base.name}
          layoutName={state.layout.name}
          dirty={state.dirty}
          initialName={freeLayoutName(
            `${base.name} variant`,
            variants.entries.map((e) => e.name),
          )}
          siblings={siblings}
          onSubmit={(name) => {
            setVarying(false);
            void makeVariant(name);
          }}
          onClose={() => setVarying(false)}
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

      {stacked && editorCard}

      {showBoard && (
        <div className="min-w-0">
          {/* At a desk, the board's card, with the board, the legend and the selected key's numbers in
          it, over the word typed, and beside them Undo and Redo with what the last edit did, which
          stay where they are whatever is selected, the editor, its tabs over the selected key's, and
          the summary. On a phone the board's card has the selected key's editor and the summary under
          the board (the page is brought down to the editor), and the key's numbers are in a popup.
          The board scrolls with the page at every width. */}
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

                    {/* The selected key's numbers: what the key adds to the layout's, beside them. */}
                    {!stacked && keyStatsOf && (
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
                        <div className="card-body gap-2 p-3 sm:p-4 min-w-0">
                          <KeyStats {...keyStatsOf} />
                        </div>
                      </section>
                    )}

                    {stacked && editor}

                    {stacked && summary}
                  </div>
                </section>
              )}
              {!stacked && <div className="lb-edit-word">{word}</div>}
            </div>

            {!stacked && (
              <div className="lb-edit-side">
                <section
                  className="card bg-base-100 border border-base-300 min-w-0"
                  aria-label="Last change"
                >
                  {/* As tall for a line that wraps as for one that does not: nothing under it moves. */}
                  <div className="flex items-center gap-2 min-w-0 min-h-12 px-3 py-1 sm:px-4">
                    <LastChange
                      {...lastChange}
                      none={
                        <p className="text-xs opacity-70">
                          Edit a key to see here what it does to Effort and SFB.
                        </p>
                      }
                    />
                    {undoRedo}
                  </div>
                </section>
                {editorCard}
                <div className="card bg-base-100 border border-base-300 min-w-0">
                  <div className="card-body gap-2 p-3 sm:p-4 min-w-0">{summary}</div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {!showBoard && (
        <div className="card bg-base-100 border border-base-300 min-w-0">
          <div className="card-body gap-3 p-3 sm:p-4">{summary}</div>
        </div>
      )}

      {shown && !stacked && (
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

      {shown && detailsOpen && (
        <MetricDialog
          key={detailsOf}
          results={detailsOpen}
          selected={{ ruleId: selectedRule, item: selectedItem }}
          closeOnPick
          onHighlightItem={(ruleId, index) => {
            highlightItem(ruleId, index);
            revealOutline();
          }}
          ruleSet={shownRules ?? ready?.rules}
          ruler={ruler}
          describeItem={(item) => describeKeys(typedCompiled, item)}
          layerNames={typedCompiled.layers.map((l) => l.name)}
          onClose={() => setDetailsOf(null)}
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
 * its own: what draws it puts it in one, beside the board at a desk, the board's on a phone.
 */
function SummaryCard({
  keyMetrics,
  shown,
  provisional,
  stale,
  progress,
  params,
  corpusName,
  languages,
  history,
  historyControls,
  onText,
  languageGap,
  lettersLacked,
  onSelect,
  details,
  ruler,
  failed,
}: {
  /** The button of the selected key's numbers, at the right of the heading, if there is one. */
  keyMetrics: ReactNode;
  shown: ReportDTO | null;
  provisional: boolean;
  stale: boolean;
  progress: { done: number; total: number } | null;
  params: Params;
  corpusName: string;
  /** What the layout can write of each language it is for, as its list has them. */
  languages: LanguageCoverage[];
  /** What the last edit did, and Undo and Redo, where they are not beside the board. */
  history: ReactNode;
  historyControls: ReactNode;
  /** Put the page on this corpus alone. */
  onText: (corpus: string) => void;
  languageGap: { name: string; missingRequired: string[] } | null;
  /** The letters of the text the layout cannot type, for which its numbers are not rated. */
  lettersLacked: readonly string[];
  onSelect: (id: string) => void;
  /** The metrics each item opens in a popup, by its id; null where the page lists them all below. */
  details: ReadonlyMap<string, readonly RuleResult[]> | null;
  /** Where the badges of Effort and SFB lead: the ruler of the rule set the numbers were rated on. */
  ruler: HelpTopic | undefined;
  /** Whether there will be no numbers to wait for: the analysis cannot be made. */
  failed: boolean;
}) {
  const others = details?.get(OTHER_DETAILS);
  return (
    <section className="lb-edit-summary min-w-0" aria-label="Summary">
      <Collapsible
        id="analyze.summary"
        title="Summary"
        extra={
          <>
            <HelpLink help={HELP.headline} />
            {/* The narrowest phones have no room for all of it beside the key's button, which would go
                to a row of its own until the numbers land. It is read out whole. */}
            {provisional && (
              <span className="text-xs opacity-70">
                {keyMetrics ? (
                  <>
                    estimate<span className="max-[374.98px]:sr-only"> after swap</span>
                  </>
                ) : (
                  'estimate after swap'
                )}
              </span>
            )}
            {stale && !provisional && <span className="text-xs opacity-70">updating…</span>}
            {keyMetrics}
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
          {history}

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
              {/* Over the numbers, where the ratings are missed; it says what the note under them would. */}
              <NotRated missing={lettersLacked} />
              {details && <p className="text-xs opacity-70">Tap a number for its details.</p>}
              <SummaryStrip
                results={shown.results}
                onSelect={onSelect}
                popup={details !== null}
                others={others ? { id: OTHER_DETAILS, count: others.length } : null}
                ruler={ruler}
              />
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

          {languageGap && lettersLacked.length === 0 && (
            <p className="lb-warn-note text-xs" role="note" aria-label="Language coverage">
              This layout cannot type {languageGap.missingRequired.length} character
              {languageGap.missingRequired.length === 1 ? '' : 's'} {languageGap.name} needs:{' '}
              <span className="font-mono">{languageGap.missingRequired.join(' ')}</span>.
            </p>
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
        <FamilyFilter numbers={report.results} />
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

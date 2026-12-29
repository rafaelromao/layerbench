import type { Layout } from '@layerbench/core';
import { isInlineRef } from '../contract/share-contract.js';
import type { DraftLayer, DraftUpdate } from './session.js';

/**
 * Analyze's selected layer, paired with the link (ADR 0002): what the editor knows of the layer the
 * address names. The address names a layer by its index, so an index means the same layer only on a
 * layout whose layers have not moved since the address last took one.
 */
export interface Pairing {
  /** A selection waiting for its draft to land: the layout it was made on, and its layer. */
  paired: { layout: Layout; layer: number } | null;
  /** A selection kept in this tab, not in the address: its layer's id, on this layout, in this history step. */
  local: { layout: Layout; id: string; history: number } | null;
  /** The layout last known to match the layer the address names; none once a fallback named another. */
  published: Layout | null;
  /** How many layers the published layout had. */
  publishedCount: number;
}

/**
 * The layer of `layout` a draft puts the address's `previousLayer` on: the one kept local, if it was
 * kept on this layout in this history step (`history`), else the one with the id the published
 * layout has there. None where neither names a layer `layout` has.
 */
export function resolveLayer(
  { local, published }: Pick<Pairing, 'local' | 'published'>,
  layout: Layout,
  history: number,
  previousLayer: number,
): number | undefined {
  const id =
    local?.layout === layout && local.history === history
      ? local.id
      : published?.layers[previousLayer]?.id;
  const layer = layout.layers.findIndex((layer) => layer.id === id);
  return layer < 0 ? undefined : layer;
}

/**
 * Where the address's `addressLayer` lands on `layout` (of `count` layers): the layer with the id
 * the published layout has there, else the same index, or the last layer past them all. `local`
 * when that is not the address's index and the address named a layer of the published layout: the
 * selection stays in this tab rather than move the address.
 */
export function addressLayerOn(
  { published, publishedCount }: Pick<Pairing, 'published' | 'publishedCount'>,
  layout: Layout,
  count: number,
  addressLayer: number,
): { layer: number; local: boolean } {
  const id = published?.layers[addressLayer]?.id;
  const mapped = layout.layers.findIndex((layer) => layer.id === id);
  const layer = mapped < 0 ? Math.min(addressLayer, count - 1) : mapped;
  return {
    layer,
    local: layer !== addressLayer && (id !== undefined || addressLayer < publishedCount),
  };
}

/**
 * Whether the address, as last known to name a layout matching this one, still has the same layer
 * at `layer`: writing that index as a plain number is safe only then. False past the published
 * layout's own layers (a layer added since), and false where the index now names a different
 * layer (a reorder that has not published since).
 */
export function publishedAt(published: Layout | null, layout: Layout, layer: number): boolean {
  return published !== null && published.layers[layer]?.id === layout.layers[layer]?.id;
}

/** What `draftStep` decides from. */
export interface DraftStepInput {
  /** Whether the layout in the editor is unsaved. */
  dirty: boolean;
  /** Whether it is another layout than at the step before. */
  changed: boolean;
  /** Whether a selection is waiting for its draft. */
  paired: boolean;
  /** Whether a layout is known to match the layer the address names. */
  published: boolean;
  /** The editor's layer, and the address's. */
  layer: number;
  addressLayer: number;
  /** The editor's layer count, and the published layout's. */
  count: number;
  publishedCount: number;
  /** Whether the layout in the editor is the one the session opened. */
  opened: boolean;
}

/**
 * What a step of the editor hands the session: a draft whose selection lands with it (`pair`), a
 * plain call of the session's `edited` with no selection (`edit`), or nothing. `edit` is not only
 * an Edit: a clean layout forgets any pairing and is always told, and so is the layout opened. An
 * unsaved change pairs the selection when one is already paired, when no layout is published, when
 * the selection is off the address's layer, or when the count of layers changed.
 */
export function draftStep({
  dirty,
  changed,
  paired,
  published,
  layer,
  addressLayer,
  count,
  publishedCount,
  opened,
}: DraftStepInput): 'pair' | 'edit' | 'none' {
  const stillPaired = dirty && paired;
  if (
    dirty &&
    changed &&
    (stillPaired || !published || addressLayer !== layer || publishedCount !== count)
  )
    return 'pair';
  if (!stillPaired && (changed || !dirty || opened)) return 'edit';
  return 'none';
}

/** The editor as the layer link reads it: its layout, its selected layer, and whether it is unsaved. */
export interface LayerEditor {
  layout: Layout;
  layer: number;
  /** How many layers the layout has, as compiled. */
  count: number;
  dirty: boolean;
}

/** What the layer link reads when it is called back: the editor now, and the history count now. */
export interface LayerLinkPorts {
  /** The editor as it is now, not as it was at the step that made a callback. */
  editor(): LayerEditor;
  /** How many steps through history (Back, Forward, a link followed) the view has seen. */
  history(): number;
}

/** What the link names: the layout reference and the layer. */
export interface LayerAddress {
  layoutRef: string;
  layer: number;
}

/**
 * The editor's half of pairing Analyze's selected layer with the link (ADR 0002): which selection
 * waits for its draft, which is kept in this tab only, and which layout the address's layer index
 * was last known to match. The view calls `draft` from the effect that follows the editor's
 * layout and `followAddress` from the one that follows the address, in that order in a commit,
 * and asks it before a gesture on the board writes the address's layer.
 */
export class LayerLink {
  private readonly ports: LayerLinkPorts;
  private readonly pairing: Pairing;
  /** The layout of the last draft step. */
  private edited: Layout;
  /** The layout reference and layer the address named at the last address step. */
  private addressRef: string;
  private addressAt: number;
  /** The history count at the last address step. */
  private seenHistory: number;

  constructor(
    ports: LayerLinkPorts,
    start: { edited: Layout; published: Layout; address: LayerAddress; layerHistory: number },
  ) {
    this.ports = ports;
    this.pairing = {
      paired: null,
      local: null,
      published: start.published,
      publishedCount: start.published.layers.length,
    };
    this.edited = start.edited;
    this.addressRef = start.address.layoutRef;
    this.addressAt = start.address.layer;
    this.seenHistory = start.layerHistory;
  }

  /** Whether a selection waits for its draft to land. */
  get paired(): boolean {
    return this.pairing.paired !== null;
  }

  /** The layer the address named at the last address step. */
  get addressLayer(): number {
    return this.addressAt;
  }

  /** Whether the address's plain index `layer` still names that layer of `layout` (`publishedAt`). */
  publishedAt(layout: Layout, layer: number): boolean {
    return publishedAt(this.pairing.published, layout, layer);
  }

  /** Keep `layer` of `layout` selected in this tab, not in the address, until a history step. */
  selectLocal(layout: Layout, layer: number): void {
    this.pairing.local = { layout, id: layout.layers[layer].id, history: this.ports.history() };
  }

  /**
   * A step of the editor (`view`), the address on `addressLayer`: what to hand the session's
   * `edited` (whether the layout is unsaved, and the draft update), or null for nothing. `opened`
   * is the layout the session opened; `select` puts the editor on a layer, as a paired selection
   * settled elsewhere asks.
   */
  draft(
    view: LayerEditor,
    addressLayer: number,
    opened: Layout,
    select: (layer: number) => void,
  ): { unsaved: boolean; draft?: DraftUpdate } | null {
    const pairing = this.pairing;
    const changed = this.edited !== view.layout;
    this.edited = view.layout;
    const published = () => {
      pairing.publishedCount = view.count;
      pairing.published = view.layout;
    };
    const resolve = (previousLayer: number) =>
      resolveLayer(pairing, view.layout, this.ports.history(), previousLayer);
    const step = draftStep({
      dirty: view.dirty,
      changed,
      paired: pairing.paired !== null,
      published: pairing.published !== null,
      layer: view.layer,
      addressLayer,
      count: view.count,
      publishedCount: pairing.publishedCount,
      opened: view.layout === opened,
    });
    if (!view.dirty) {
      pairing.paired = null;
      pairing.local = null;
      published();
    }
    if (step === 'pair') {
      const pair = { layout: view.layout, layer: view.layer };
      const history = this.ports.history();
      pairing.paired = pair;
      const selection: DraftLayer = {
        layer: view.layer,
        count: view.count,
        current: () => pairing.paired === pair && history === this.ports.history(),
        settled: (layer) => {
          const current = this.ports.editor();
          if (pairing.paired !== pair) return;
          pairing.paired = null;
          if (current.layout !== pair.layout || current.layer !== pair.layer) return;
          if (layer !== pair.layer) {
            const visible = Math.min(layer, current.count - 1);
            if (visible !== layer) {
              pairing.local = {
                layout: current.layout,
                id: current.layout.layers[visible].id,
                history: this.ports.history(),
              };
            }
            select(visible);
          }
        },
      };
      return { unsaved: true, draft: { published, resolveLayer: resolve, selection } };
    }
    if (step === 'edit') {
      return {
        unsaved: view.dirty,
        draft: view.dirty ? { published, resolveLayer: resolve } : undefined,
      };
    }
    return null;
  }

  /**
   * A step of the address: it names `address`, after `layerHistory` steps through history. A
   * fallback from a draft to the saved layout it is of forgets the published layout; a layer the
   * address changed, or a step through history, puts the editor on the layer it names (by its id
   * on the published layout), kept local where its index differs, and writes back an index past
   * every layer; else the editor's own layer is written there (`setLayer`) where the address may
   * take it, and the board goes back to the address's layer if it is refused.
   */
  followAddress(
    view: LayerEditor,
    address: LayerAddress,
    layerHistory: number,
    select: (layer: number) => void,
    setLayer: (layer: number) => Promise<boolean>,
  ): void {
    const pairing = this.pairing;
    const fromHistory = this.seenHistory !== layerHistory;
    this.seenHistory = layerHistory;
    const previousRef = this.addressRef;
    this.addressRef = address.layoutRef;
    if (view.dirty && isInlineRef(previousRef) && !isInlineRef(address.layoutRef)) {
      // A fallback names the saved document again. Its layer selection does not apply to the
      // draft on the board, and later selections stay local until a draft publishes.
      pairing.published = null;
      this.addressAt = address.layer;
      return;
    }
    if (this.addressAt !== address.layer || fromHistory) {
      this.addressAt = address.layer;
      pairing.paired = null;
      pairing.local = null;
      const { layer, local } = addressLayerOn(pairing, view.layout, view.count, address.layer);
      if (local) {
        pairing.local = {
          layout: view.layout,
          id: view.layout.layers[layer].id,
          history: this.ports.history(),
        };
      }
      if (layer !== view.layer) select(layer);
      if (layer !== address.layer && !pairing.local) void setLayer(layer);
      return;
    }
    if (
      address.layer !== view.layer &&
      pairing.published &&
      !pairing.paired &&
      !(
        pairing.local?.layout === view.layout &&
        pairing.local.id === view.layout.layers[view.layer].id
      )
    ) {
      const requested = view.layer;
      void setLayer(requested).then((accepted) => {
        const current = this.ports.editor();
        if (!accepted && current.layout === view.layout && current.layer === requested) {
          select(Math.min(this.addressAt, current.count - 1));
        }
      });
    }
  }
}

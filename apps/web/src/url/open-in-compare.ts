import { storedRef } from '../variants/ref.js';
import { addressTooLong } from './address-budget.js';
import { type Params, type RawSearch, toSearch } from './params.js';

/** What Compare opens a layout beside that is no variant, or whose base is gone. */
const DEFAULT_BESIDE = 'qwerty';

/**
 * Where Analyze's Compare goes: the layout as edited, as Layout A, beside its base, for a variant, or
 * Qwerty, on the same texts and rules, with the layer on show. An address too long to open, or a
 * layout too large to carry whole, opens Compare on this device only, by the custom layout, or the
 * variant, it is saved as or by a snapshot kept in this tab; and where even that will not fit,
 * Compare does not open.
 */
export type CompareHandoff =
  | { kind: 'open'; search: RawSearch }
  /** Open on this device only: `tooLarge` says whether for the layout's size or the address's. */
  | { kind: 'local'; search: RawSearch; tooLarge: boolean }
  /**
   * Not opened: the layout too large or its address too long, with nothing kept on this device to
   * open it by; or too long even by what is kept here.
   */
  | { kind: 'refused'; why: 'too-large' | 'too-long' | 'local-too-long' };

/**
 * The decision, from the link the layout session has written (`ref`, and whether its layout is
 * over the reader's limit), the choices on show, the layer, whether the layout has a draft or is
 * stored, and what it is a variant of (`base`, as a link names it; null for any other layout, and
 * for a variant whose base is gone). `localSnapshot` keeps the layout in this tab and names it; it is
 * asked for only when the layout must open on this device and is not a clean custom layout or
 * variant.
 */
export function openInCompare(
  {
    params,
    ref,
    tooLarge,
    layer,
    dirty,
    storedId,
    base,
    origin,
  }: {
    params: Params;
    ref: string;
    tooLarge: boolean;
    layer: number;
    dirty: boolean;
    storedId: string | null;
    base: string | null;
    origin: string;
  },
  localSnapshot: () => string | null,
): CompareHandoff {
  const next = toSearch(params, { layoutRef: ref, layer });
  const { layer: _layer, ...compareSearch } = next;
  const destination: RawSearch = {
    ...compareSearch,
    b: base ?? DEFAULT_BESIDE,
    ...(layer > 0 && { layerA: String(layer) }),
  };
  if (!(tooLarge || addressTooLong('compare', destination, origin))) {
    return { kind: 'open', search: destination };
  }
  const localRef = !dirty && storedId !== null ? storedRef(storedId) : localSnapshot();
  if (localRef === null) return { kind: 'refused', why: tooLarge ? 'too-large' : 'too-long' };
  const localOnly: RawSearch = { ...destination, layout: localRef };
  if (addressTooLong('compare', localOnly, origin))
    return { kind: 'refused', why: 'local-too-long' };
  return { kind: 'local', search: localOnly, tooLarge };
}

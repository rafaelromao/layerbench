import {
  type Binding,
  legend,
  plainPath,
  type SpecialFeature,
  type SpecialFeatureKind,
  specialFeatures,
} from '@layerbench/core';
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { Carousel, CarouselHint, Keycap, revealInCarousel, Slide } from './Carousel.js';
import type { PanelProps, Send, ShowLayer } from './panel-props.js';
import type { EditState } from './reducer.js';

/**
 * Each kind of special feature, in the order the panel lists them, what a slide of it says, and the
 * theme colour of its band.
 */
const FEATURE_GROUPS: [SpecialFeatureKind, string, string][] = [
  ['adaptive', 'Adaptive key', 'primary'],
  ['alt_repeat', 'Alt repeat', 'secondary'],
  ['macro', 'Macro', 'accent'],
  ['mod_morph', 'Mod morph', 'info'],
];

/**
 * The layout's special features, a slide each, kind by kind, on a key that shows what
 * the feature's key or combo types: every use names its layer and key, or its combo, and picking it
 * shows it on the board under the strip — the key selected on its layer, or the combo open, as the
 * Combos tab opens one. The slide of the key or combo open is the current one, brought into view in
 * the strip however it was picked, a click on the board included.
 */
function useFeatureSlides(
  state: EditState,
  send: Send,
  panel: RefObject<HTMLElement | null>,
  onShow?: () => void,
  onLayer: ShowLayer = (_, after) => after(),
): ReactNode[] {
  const features = useMemo(() => specialFeatures(state.layout), [state.layout]);
  const { compiled } = state;
  /** Where a feature is, as the board has it open: a key on its layer, or a combo. */
  const placeAt = (f: SpecialFeature) =>
    f.combo !== undefined ? `combo ${f.comboIndex}` : `${f.layer} ${f.key}`;
  const openAt =
    state.combo !== null
      ? `combo ${state.combo}`
      : state.selected === null
        ? ''
        : `${compiled.layers[state.layer]?.id} ${state.selected}`;
  // Whether the open key or combo has a slide here: one that appears for it, as a key is given a
  // macro, is brought into view too.
  const hasSlide = features.some((f) => placeAt(f) === openAt);
  useEffect(() => {
    if (openAt === '' || !hasSlide) return;
    // A key can hold two features: the first of its slides is the one brought into view.
    const slides = panel.current?.querySelectorAll<HTMLElement>('[data-at]') ?? [];
    const slide = [...slides].find((s) => s.dataset.at === openAt);
    if (slide) revealInCarousel(slide);
  }, [panel, openAt, hasSlide]);
  const show = (f: SpecialFeature) => {
    const prepare = () => {
      onShow?.();
      // Whatever the board is doing gives way: a pick of a combo's keys would keep its clicks, and an
      // armed swap would add its key to the one shown.
      send({ type: 'comboPickCancel' });
      send({ type: 'cancelSwap' });
    };
    if (f.combo !== undefined) {
      const combo = f.comboIndex === undefined ? undefined : state.layout.combos?.[f.comboIndex];
      if (f.comboIndex === undefined || combo === undefined) return;
      // The board turns to the first layer the combo works on, as the Combos tab does.
      const first = combo.layers?.[0] ?? state.layout.layers[0]?.id;
      const layer = first === undefined ? 0 : (compiled.layerIndex.get(first) ?? 0);
      const index = f.comboIndex;
      onLayer(layer, () => {
        prepare();
        send({ type: 'selectCombo', combo: index, layer });
      });
      return;
    }
    const layer = f.layer === undefined ? undefined : compiled.layerIndex.get(f.layer);
    if (layer === undefined || f.key === undefined) return;
    const keyId = f.key;
    onLayer(layer, () => {
      prepare();
      send({ type: 'selectLayer', layer });
      send({ type: 'keyClick', keyId });
    });
  };
  /**
   * What the feature types, as the board would draw it: its key, or its combo. A use inside one of
   * the key's other branches, such as the macro a mod morph types when shifted, is not what its key
   * is drawn as, so it is drawn as what it types itself.
   */
  const typedBy = (f: SpecialFeature) => {
    let binding: Binding | undefined;
    let held: Binding | undefined;
    if (f.combo !== undefined) {
      held = f.comboIndex === undefined ? undefined : state.layout.combos?.[f.comboIndex]?.binding;
      binding = held;
    } else {
      const layer = f.layer === undefined ? undefined : compiled.layerIndex.get(f.layer);
      const key = f.key === undefined ? undefined : compiled.keyIndex.get(f.key);
      binding =
        layer === undefined || key === undefined ? undefined : compiled.layers[layer].bindings[key];
      const bindings = layer === undefined ? undefined : state.layout.layers[layer]?.bindings;
      held = f.key === undefined ? undefined : (bindings?.[f.key] ?? bindings?.['*']);
    }
    if (held && !plainPath(held).includes(f.binding)) binding = f.binding;
    return binding ? legend(compiled, binding) : null;
  };
  const placeOf = (f: SpecialFeature) => {
    if (f.combo !== undefined) return `Combo ${f.combo}`;
    const layer = f.layer === undefined ? undefined : compiled.layerIndex.get(f.layer);
    return `${layer === undefined ? f.layer : compiled.layers[layer].name} · ${f.key}`;
  };

  return FEATURE_GROUPS.flatMap(([kind, title, accent]) =>
    features
      .filter((f) => f.feature === kind)
      .map((f, i) => {
        const at = placeAt(f);
        const current = at === openAt;
        const typed = typedBy(f);
        return (
          <Slide
            // biome-ignore lint/suspicious/noArrayIndexKey: one key can hold a feature twice
            key={`${kind}-${f.layer}-${f.key}-${f.combo}-${f.label}-${i}`}
            current={current}
            data-at={at}
            style={{ '--lb-accent': `var(--color-${accent})` } as CSSProperties}
            className="lb-slide-wide lb-slide-accent lb-slide-pick"
          >
            <button
              type="button"
              className="lb-slide-button"
              aria-current={current ? 'true' : undefined}
              onClick={() => show(f)}
            >
              <Keycap
                small
                aria-hidden="true"
                symbol={typed?.tap || '·'}
                hold={typed?.hold || undefined}
              />
              <span className="lb-behavior-text">
                <span className="font-mono text-xs opacity-70">{placeOf(f)}</span>
                <span className="lb-behavior-label">{f.label}</span>
                {/* The kind, where the name does not already say it. */}
                {f.label.toLowerCase() !== title.toLowerCase() && (
                  <span className="lb-behavior-kind">{title}</span>
                )}
              </span>
            </button>
          </Slide>
        );
      }),
  );
}

/**
 * Special Behaviors: every use of an adaptive key, alt repeat, macro, mod morph and sentence space,
 * a card each, to pick and see on the board.
 */
export function BehaviorsPanel({
  state,
  send,
  onShow,
  onLayer,
}: PanelProps & {
  onLayer?: ShowLayer;
  /** Before a feature is shown on the board: a word playing there would hide it. */
  onShow?: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const slides = useFeatureSlides(state, send, panel, onShow, onLayer);
  return (
    <section ref={panel} className="space-y-2 min-w-0" aria-label="Special features">
      <Carousel label="Special behaviors" className="lb-carousel-short">
        {slides.length === 0 && (
          <Slide className="lb-slide-wide text-xs">
            This layout has no adaptive keys, alt repeats, macros, mod morphs or sentence spaces.
          </Slide>
        )}
        {slides}
      </Carousel>
      <CarouselHint short="Pick a use to see it on the board below.">
        Pick a use to see it on the board below: its layer turned up with the key selected, or the
        combo open. Adaptive keys, alt repeats and sentence spaces need a ZMK module, linked in the
        key editor.
      </CarouselHint>
    </section>
  );
}

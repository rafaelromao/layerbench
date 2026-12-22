import { legend } from '@layerbench/core';
import { useEffect, useRef } from 'react';
import { Keyboard } from '../../components/Keyboard.js';
import { Carousel, CarouselHint, Keycap, revealInCarousel, Slide } from './Carousel.js';
import type { PanelProps, ShowLayer } from './panel-props.js';
import { shownLayer } from './reducer.js';

/**
 * Combos: a strip of small boards, one for each combo, with the combo's keys marked and what it
 * types under them. Picking one opens it in the combo editor, with the same controls as a key. The
 * last card makes a new one: pick its keys on the board, add it, and give it an output there.
 *
 * A combo opened from anywhere else, such as its box on the board, is brought into view in the
 * strip and takes focus there, so the card and the board name the same one.
 */
export function CombosPanel({
  state,
  send,
  onShow,
  onPick,
  onLayer = (_, after) => after(),
}: PanelProps & {
  onLayer?: ShowLayer;
  /** Before a combo is shown on the board: a word playing there would hide it. */
  onShow?: () => void;
  /** When the keys of a new combo are about to be picked on the board. */
  onPick?: () => void;
}) {
  const { compiled, layout } = state;
  const combos = layout.combos ?? [];
  const layerName = compiled.layers[state.layer].name;
  const picking = state.comboPick !== null && state.comboPickFor === null;
  const chosen = state.comboPick ?? [];
  const panel = useRef<HTMLElement>(null);
  // The picks made when the tab came up: a combo open then is shown, but not taken focus for, so
  // arrowing between tabs keeps focus on the tab.
  const seenPicks = useRef(state.comboPicks);
  // Brought into view, and given focus, each time a combo is picked, wherever it is picked from: the
  // card, a box on the board, a new combo added. An Undo or a removal that moves the open combo is
  // no pick, and takes no focus from the button that was pressed. The combo is read as it stands
  // when a pick lands: the pick is what this answers to.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useEffect(() => {
    if (state.combo === null) return;
    const card = panel.current?.querySelector<HTMLElement>(`[data-combo="${state.combo}"]`);
    if (!card) return;
    revealInCarousel(card);
    if (seenPicks.current !== state.comboPicks) {
      card.querySelector<HTMLElement>('.lb-combo-slide-pick')?.focus({ preventScroll: true });
    }
    seenPicks.current = state.comboPicks;
  }, [state.comboPicks]);
  return (
    <section ref={panel} className="space-y-2 min-w-0" aria-label="Combos">
      <Carousel label="Combo boards" className="lb-carousel-short">
        {combos.map((c, i) => {
          const name = c.keys.join('+');
          const shown = legend(compiled, c.binding);
          const layerIds = c.layers ?? layout.layers.map((l) => l.id);
          const on = compiled.layerIndex.get(layerIds[0]) ?? 0;
          const open = state.combo === i;
          const layersText =
            layerIds.length === layout.layers.length
              ? 'every layer'
              : layerIds.map((id) => layout.layers.find((l) => l.id === id)?.name ?? id).join(', ');
          // A command stays on the keyboard, and the analysis never presses it.
          const cardLayers = c.role === 'command' ? `${layersText} · not typed` : layersText;
          return (
            // By place: a custom layout can hold two combos under one id.
            // biome-ignore lint/suspicious/noArrayIndexKey: the place is what a card edits
            <Slide key={i} current={open} className="lb-combo-slide lb-slide-pick" data-combo={i}>
              <button
                type="button"
                className="lb-combo-slide-pick"
                aria-label={`Edit ${name}`}
                aria-pressed={open}
                // The board turns to the first layer the combo works on, as its card is drawn, so
                // the combo is there to be seen selected. Closing it leaves the board as it is.
                onClick={() => {
                  if (open) send({ type: 'selectCombo', combo: null });
                  else
                    onLayer(on, () => {
                      onShow?.();
                      send({ type: 'selectCombo', combo: i, layer: on });
                    });
                }}
              >
                <span className="lb-combo-slide-board">
                  <Keyboard
                    compiled={compiled}
                    layer={on}
                    highlight={c.keys.flatMap((k) => compiled.keyIndex.get(k) ?? [])}
                    interactive={false}
                    className="w-full"
                  />
                </span>
                <span className="lb-combo-slide-foot">
                  <Keycap small symbol={shown.tap || '·'} hold={shown.hold || undefined} />
                  <span className="lb-combo-slide-text">
                    <span className="lb-combo-slide-keys font-mono">{name}</span>
                    <span className="lb-combo-slide-layers" title={cardLayers}>
                      {cardLayers}
                    </span>
                  </span>
                </span>
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-xs lb-slide-remove"
                aria-label={`Remove ${name}`}
                onClick={() => send({ type: 'edit', edit: { kind: 'removeCombo', combo: i } })}
              >
                ✕
              </button>
            </Slide>
          );
        })}
        <Slide className="lb-slide-new">
          {picking ? (
            <div className="flex w-full flex-col gap-2 max-sm:gap-1">
              <output aria-label="Combo keys picked" className="font-mono text-xs">
                {chosen.length > 0 ? chosen.join('+') : 'Click the keys on the board'}
              </output>
              {/* Side by side on a phone, where the strip is short. */}
              <div className="flex flex-col gap-2 max-sm:flex-row max-sm:gap-1">
                <button
                  type="button"
                  className="btn btn-xs btn-primary max-sm:flex-1"
                  disabled={chosen.length < 2}
                  onClick={() => {
                    send({
                      type: 'edit',
                      edit: {
                        kind: 'addCombo',
                        layer: shownLayer(state),
                        keys: chosen,
                        binding: { kind: 'none' },
                      },
                    });
                    // The new combo is last: open it, to give it an output.
                    send({ type: 'selectCombo', combo: combos.length });
                  }}
                >
                  Add combo on {layerName}
                </button>
                <button
                  type="button"
                  className="btn btn-xs btn-ghost"
                  onClick={() => send({ type: 'comboPickCancel' })}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="lb-slide-new-button"
              onClick={() => {
                send({ type: 'comboPickStart' });
                onPick?.();
              }}
            >
              <span aria-hidden="true" className="lb-slide-new-mark">
                +
              </span>
              <span>New combo</span>
            </button>
          )}
        </Slide>
      </Carousel>
      <CarouselHint short="Pick a combo to edit it on the board below, or add one.">
        A combo types when its keys go down together. Pick one to edit it on the board below, or add
        a new one.
      </CarouselHint>
    </section>
  );
}

import {
  type Edit,
  freeCondition,
  LAYER_COLORS,
  type LayerColor,
  layerReachedFrom,
} from '@layerbench/core';
import { type CSSProperties, useEffect, useId, useRef, useState } from 'react';
import { layerColourOf } from '../../components/layer-colour.js';
import { Carousel, CarouselHint, revealInCarousel, Slide } from './Carousel.js';
import { ImportLayers } from './ImportLayers.js';
import { LayerChips, TextField } from './inspector/controls.js';
import type { PanelProps } from './panel-props.js';

const COLOUR_NAMES: Record<LayerColor, string> = {
  blue: 'Blue',
  green: 'Green',
  amber: 'Amber',
  red: 'Red',
  violet: 'Violet',
  teal: 'Teal',
  lime: 'Lime',
};

/**
 * The colour a layer is drawn in, a circle for each as one group of radios: Automatic, the one its
 * place in the list gives it, or one of the palette's, each tuned for both themes. The one picked
 * wears a ring and a check, so it reads without its colour; Automatic is dashed, filled with the
 * colour the layer has by its place, which is the text colour for the base layer.
 */
function LayerColourPicker({
  layerName,
  index,
  value,
  onChange,
}: {
  layerName: string;
  index: number;
  value: LayerColor | undefined;
  onChange: (color: LayerColor | undefined) => void;
}) {
  const name = useId();
  const options: readonly (readonly [LayerColor | undefined, string])[] = [
    [undefined, 'Automatic'],
    ...LAYER_COLORS.map((c) => [c, COLOUR_NAMES[c]] as const),
  ];
  return (
    <div role="radiogroup" aria-label={`Colour of layer ${layerName}`} className="lb-layer-colours">
      {options.map(([color, text]) => (
        <label
          key={color ?? 'automatic'}
          className="lb-colour"
          title={
            color
              ? text
              : `Automatic: ${index === 0 ? 'the text colour' : 'by its place in the list'}`
          }
        >
          <input
            type="radio"
            name={name}
            aria-label={text}
            className={color ? 'lb-colour-radio' : 'lb-colour-radio lb-colour-auto'}
            style={{ '--lb-colour': layerColourOf(index, color) } as CSSProperties}
            checked={value === color}
            onChange={() => onChange(color)}
          />
        </label>
      ))}
    </div>
  );
}

/**
 * Layers: their names and their order, then the conditions that bring a layer on by themselves, and
 * last the two cards that make one more of either. Order matters for one thing — when two layers
 * are on at once, a key comes from the one further along — and the base layer, which every key
 * falls back to, stays first. Dragging a card moves it; the arrows do the same without a pointer.
 */
export function LayersPanel({ state, send }: PanelProps) {
  const [importing, setImporting] = useState(false);
  const [newLayer, setNewLayer] = useState('');
  const [dragging, setDragging] = useState<number | null>(null);
  const layers = state.layout.layers;
  const conditions = state.layout.conditionalLayers?.length ?? 0;
  const nameOf = (i: number) => layers[i].name ?? layers[i].id;
  const panel = useRef<HTMLDivElement>(null);
  // A layer or a condition added lands before the cards that add them, which move on with it: it is
  // brought into view, so what was just made is not left off to the side. The board turns to a new
  // layer, a copy of one included, which is where it stands.
  const counts = useRef({ layers: layers.length, conditions });
  useEffect(() => {
    const before = counts.current;
    counts.current = { layers: layers.length, conditions };
    const added =
      layers.length > before.layers
        ? `[data-layer="${state.layer}"]`
        : conditions > before.conditions
          ? `[data-condition="${conditions - 1}"]`
          : null;
    const slide = added && panel.current?.querySelector<HTMLElement>(added);
    if (!slide) return;
    revealInCarousel(slide);
    // Focus the card itself. Focusing the name field brings up a phone’s keyboard.
    if (state.lastEdit?.status === 'landed' && state.lastEdit.at.imported) {
      slide.focus({ preventScroll: true });
    }
  }, [layers.length, conditions, state.layer, state.lastEdit]);

  return (
    <div ref={panel} className="space-y-2 min-w-0">
      <Carousel label="Layers">
        {layers.map((layer, i) => (
          <Slide
            key={layer.id}
            data-layer={i}
            tabIndex={-1}
            aria-label={nameOf(i)}
            draggable={i > 0}
            onDragStart={(e) => {
              e.dataTransfer.setData('text/plain', String(i));
              e.dataTransfer.effectAllowed = 'move';
              setDragging(i);
            }}
            onDragEnd={() => setDragging(null)}
            onDragOver={(e) => {
              if (dragging !== null && i > 0) e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              const from = Number(e.dataTransfer.getData('text/plain'));
              setDragging(null);
              const moved = layers[from]?.id;
              if (Number.isInteger(from) && moved) {
                send({ type: 'edit', edit: { kind: 'moveLayer', layer: moved, to: i } });
              }
            }}
            // Its band and its number are the colour its keys are drawn in on the board.
            style={{ '--lb-accent': layerColourOf(i, layer.color) } as CSSProperties}
            className={`lb-slide-wide lb-slide-accent lb-layer-slide ${dragging === i ? 'opacity-50' : ''}`}
          >
            <div className="lb-layer-head">
              <span
                aria-hidden="true"
                className={`lb-layer-no ${i === 0 ? 'lb-layer-no-base' : ''}`}
              >
                {i + 1}
              </span>
              <TextField
                label={`Name of layer ${nameOf(i)}`}
                value={layer.name ?? layer.id}
                className="input-xs w-full"
                mono={false}
                onCommit={(name) =>
                  send({ type: 'edit', edit: { kind: 'renameLayer', layer: layer.id, name } })
                }
              />
            </div>
            <div className="lb-layer-meta">
              <LayerColourPicker
                layerName={nameOf(i)}
                index={i}
                value={layer.color}
                onChange={(color) =>
                  send({ type: 'edit', edit: { kind: 'colorLayer', layer: layer.id, color } })
                }
              />
            </div>
            <div className="lb-layer-foot">
              <div className="lb-layer-moves">
                {i === 0 ? (
                  <span className="badge badge-ghost badge-sm">base</span>
                ) : (
                  <>
                    <span aria-hidden="true" className="lb-layer-grip" title="Drag to move">
                      ⠿
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs btn-square"
                      aria-label={`Move ${nameOf(i)} left`}
                      disabled={i <= 1}
                      onClick={() =>
                        send({
                          type: 'edit',
                          edit: { kind: 'moveLayer', layer: layer.id, to: i - 1 },
                        })
                      }
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs btn-square"
                      aria-label={`Move ${nameOf(i)} right`}
                      disabled={i === layers.length - 1}
                      onClick={() =>
                        send({
                          type: 'edit',
                          edit: { kind: 'moveLayer', layer: layer.id, to: i + 1 },
                        })
                      }
                    >
                      →
                    </button>
                  </>
                )}
              </div>
              <div className="lb-layer-edits">
                <button
                  type="button"
                  className="btn btn-ghost btn-xs btn-square"
                  aria-label={`Duplicate ${nameOf(i)}`}
                  title="Duplicate"
                  onClick={() =>
                    send({ type: 'edit', edit: { kind: 'duplicateLayer', layer: layer.id } })
                  }
                >
                  ⧉
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs btn-square"
                  aria-label={`Remove ${nameOf(i)}`}
                  title={i === 0 ? 'The base layer cannot be removed' : 'Remove'}
                  disabled={i === 0}
                  // A layer still in use is refused with the keys that use it.
                  onClick={() =>
                    send({ type: 'edit', edit: { kind: 'removeLayer', layer: layer.id } })
                  }
                >
                  ✕
                </button>
              </div>
            </div>
          </Slide>
        ))}

        <ConditionCards state={state} send={send} />

        <Slide className="lb-slide-new lb-slide-wide">
          <form
            className="flex w-full flex-col items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              send({ type: 'edit', edit: { kind: 'addLayer', name: newLayer } });
              setNewLayer('');
            }}
          >
            <span aria-hidden="true" className="lb-slide-new-mark">
              +
            </span>
            <span className="lb-slide-title">New layer</span>
            <input
              aria-label="New layer name"
              placeholder={`Layer ${layers.length + 1}`}
              className="input input-xs input-bordered w-full"
              value={newLayer}
              onChange={(e) => setNewLayer(e.target.value)}
            />
            <div className="flex gap-2">
              <button type="submit" className="btn btn-xs">
                Add layer
              </button>
              <button
                type="button"
                aria-haspopup="dialog"
                className="btn btn-xs"
                onClick={() => setImporting(true)}
              >
                Import layers…
              </button>
            </div>
          </form>
        </Slide>

        <NewConditionCard state={state} send={send} />
      </Carousel>
      {importing && <ImportLayers state={state} send={send} onClose={() => setImporting(false)} />}
      <CarouselHint>
        When two layers are on at once, a key comes from the one further right. The first is the
        base layer, which every key falls back to. A condition brings a layer on while the layers it
        waits for are on, as ZMK's conditional layers do.
      </CarouselHint>
    </div>
  );
}

/**
 * Layers that come on by themselves while others are on, as ZMK's conditional layers: Extras while
 * Numbers and Symbols are both held. Each condition lists the layers it waits for, and the one it
 * brings on, in a card of its own.
 */
function ConditionCards({ state, send }: PanelProps) {
  const layers = state.layout.layers;
  const conditions = state.layout.conditionalLayers ?? [];
  const base = layers[0]?.id ?? '';
  const others = layers.slice(1);
  const nameOf = (id: string) => layers.find((l) => l.id === id)?.name ?? id;
  const placeOf = (id: string) => layers.findIndex((l) => l.id === id);
  const edit = (e: Edit) => send({ type: 'edit', edit: e });
  const toggle = (list: readonly string[], id: string) =>
    list.includes(id) ? list.filter((l) => l !== id) : [...list, id];
  return conditions.map((c, i) => {
    // A layer later in the list is drawn over an earlier one, so one brought on before a
    // layer it waits for shows only where that layer's keys let it through.
    const over = c.if.filter((id) => placeOf(id) > placeOf(c.then));
    // A layer a condition brings on comes on no other way: what reaches it stops doing so.
    const reaching = layerReachedFrom(state.layout, c.then, { tested: false });
    return (
      <Slide
        // biome-ignore lint/suspicious/noArrayIndexKey: the place is what a slide edits, and a key of its layers would change with each edit, the slide losing focus
        key={i}
        // The band is the colour of the layer it brings on.
        style={
          {
            '--lb-accent': layerColourOf(placeOf(c.then), layers[placeOf(c.then)]?.color),
          } as CSSProperties
        }
        data-condition={i}
        className="lb-slide-wide lb-slide-accent space-y-1"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="lb-slide-title">Condition {i + 1}</span>
          <button
            type="button"
            className="btn btn-ghost btn-xs btn-square"
            aria-label={`Remove the condition for ${nameOf(c.then)}`}
            onClick={() => edit({ kind: 'removeConditionalLayer', condition: i })}
          >
            ✕
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1 text-xs">
          <span>while</span>
          <LayerChips
            compiled={state.compiled}
            label={`Layers ${nameOf(c.then)} waits for`}
            value={c.if}
            omit={[base, c.then]}
            onChange={(id) =>
              edit({ kind: 'updateConditionalLayer', condition: i, if: toggle(c.if, id) })
            }
          />
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span>bring on</span>
          <select
            aria-label={`Layer condition ${i + 1} brings on`}
            className="select select-xs w-auto min-w-0"
            value={c.then}
            onChange={(e) =>
              edit({ kind: 'updateConditionalLayer', condition: i, then: e.target.value })
            }
          >
            {others.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name ?? l.id}
              </option>
            ))}
          </select>
        </div>
        {over.length > 0 && (
          <p className="text-[11px] text-warning">
            {nameOf(c.then)} comes before {over.map(nameOf).join(' and ')} in the list, so their
            keys cover it: move it after them.
          </p>
        )}
        {reaching.length > 0 && (
          <p className="text-[11px] text-warning">
            {nameOf(c.then)} comes on only by this condition, so these no longer bring it on:{' '}
            {reaching.join(', ')}.
          </p>
        )}
      </Slide>
    );
  });
}

/** The card that adds a condition, with the reason it cannot when no layer is left for one. */
function NewConditionCard({ state, send }: PanelProps) {
  const free = freeCondition(state.layout);
  const noneFree = useId();
  return (
    <Slide className="lb-slide-new">
      <button
        type="button"
        className="lb-slide-new-button"
        disabled={!free}
        aria-describedby={free ? undefined : noneFree}
        onClick={() =>
          free && send({ type: 'edit', edit: { kind: 'addConditionalLayer', ...free } })
        }
      >
        <span aria-hidden="true" className="lb-slide-new-mark">
          +
        </span>
        <span className="lb-slide-title">New condition</span>
      </button>
      {!free && (
        <p id={noneFree} className="text-[11px] opacity-70">
          {state.layout.layers.length < 3
            ? 'A condition needs two layers besides the base one.'
            : 'Every layer besides the base one comes on by a condition or is waited for by one.'}
        </p>
      )}
    </Slide>
  );
}

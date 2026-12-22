import {
  addableKeys,
  boardKeys,
  GEOMETRY_PRESET_IDS,
  geometryWithKeys,
  keysInUse,
} from '@layerbench/core';
import { useMemo, useState } from 'react';
import { Carousel, CarouselHint, Slide } from './Carousel.js';
import type { PanelProps } from './panel-props.js';

/**
 * How the layout's one-shot layers or keys release: as soon as the next key goes down, whether a
 * modifier held meanwhile is let through, and after how long unused. A one-shot key of its own may
 * still say otherwise; the values shown are what the analysis uses.
 */
function OneShotDefaults({
  which,
  title,
  state: { layout, compiled },
  send,
}: PanelProps & { which: 'sl' | 'sk'; title: string }) {
  const shown = compiled.behaviorDefaults[which];
  const set = (field: 'quickRelease' | 'ignoreModifiers' | 'releaseAfterMs', value: unknown) =>
    send({
      type: 'edit',
      edit: {
        kind: 'setBehaviorDefaults',
        defaults: {
          ...layout.behaviorDefaults,
          [which]: { ...layout.behaviorDefaults?.[which], [field]: value },
        },
      },
    });
  return (
    <Slide className="lb-slide-wide">
      <fieldset className="space-y-1" aria-label={title}>
        <legend className="lb-slide-title">{title}</legend>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            className="checkbox checkbox-xs"
            checked={shown.quickRelease}
            onChange={(e) => set('quickRelease', e.target.checked)}
          />
          Release as the next key goes down
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            className="checkbox checkbox-xs"
            checked={shown.ignoreModifiers}
            onChange={(e) => set('ignoreModifiers', e.target.checked)}
          />
          Stay on while a modifier is pressed
        </label>
        <label className="flex items-center gap-2 text-xs">
          Release after
          <input
            type="number"
            min={0}
            step={50}
            aria-label={`${title}: release after, in milliseconds`}
            className="input input-xs input-bordered w-20"
            value={shown.releaseAfterMs}
            onChange={(e) => {
              const ms = Number(e.target.value);
              if (Number.isFinite(ms) && ms >= 0) set('releaseAfterMs', ms);
            }}
          />
          ms
        </label>
      </fieldset>
    </Slide>
  );
}

/** The most a key unit of the board of the Configuration tab takes, in pixels. */
const GEO_UNIT = 30;
/**
 * The height the board has in its slide, in pixels: a taller board has smaller keys, and the
 * tallest, the columnar ones, still have keys of 24px, which a finger can hit.
 */
const GEO_BOARD_HEIGHT = 114;

/**
 * The board's keys, each one to take away, and beside them the places a key can be added. A key
 * can go only when it does nothing on any layer, which a key in use says by being disabled.
 */
function GeometryBoard({ state, send }: PanelProps) {
  const { layout } = state;
  const keys = useMemo(() => boardKeys(layout), [layout]);
  const addable = useMemo(() => addableKeys(layout), [layout]);
  const used = useMemo(() => keysInUse(layout), [layout]);
  const [stays, setStays] = useState<string | null>(null);
  const all = [...keys, ...addable];
  const left = Math.min(...all.map((k) => k.x - k.w / 2));
  const top = Math.min(...all.map((k) => k.y - k.h / 2));
  const width = Math.max(...all.map((k) => k.x + k.w / 2)) - left;
  const height = Math.max(...all.map((k) => k.y + k.h / 2)) - top;
  const unit = Math.min(GEO_UNIT, GEO_BOARD_HEIGHT / height);
  const place = (k: (typeof all)[number]) => ({
    left: (k.x - k.w / 2 - left) * unit,
    top: (k.y - k.h / 2 - top) * unit,
    width: k.w * unit - 1,
    height: k.h * unit - 1,
    transform: k.rotation ? `rotate(${k.rotation}deg)` : undefined,
  });
  const set = (change: Parameters<typeof geometryWithKeys>[1]) =>
    send({
      type: 'edit',
      edit: { kind: 'setGeometry', geometry: geometryWithKeys(layout, change) },
    });
  return (
    // The slide is as wide as the board, and the padding (2 × 12px) and border (2 × 1px) it adds.
    <Slide className="space-y-1" style={{ width: Math.max(width * unit, 220) + 26 }}>
      <span className="lb-slide-title">Keys</span>
      <fieldset
        className="lb-geo"
        aria-label="Keys of the board"
        style={{ width: width * unit, height: height * unit }}
      >
        {keys.map((k) => {
          const why = used.get(k.id);
          return (
            <button
              key={k.id}
              type="button"
              className="lb-geo-key"
              style={place(k)}
              aria-disabled={why !== undefined}
              aria-label={`Remove key ${k.id}`}
              title={why === undefined ? `Take ${k.id} away` : `${k.id} stays: ${why}`}
              onClick={() => {
                // A key in use says why it stays, where a finger or a keyboard can read it.
                setStays(why === undefined ? null : `${k.id} stays: ${why}.`);
                if (why === undefined) set({ remove: [k.id] });
              }}
            >
              {k.id}
            </button>
          );
        })}
        {addable.map((k) => (
          <button
            key={k.id}
            type="button"
            className="lb-geo-key lb-geo-key-add"
            style={place(k)}
            aria-label={`Add key ${k.id}`}
            title={`Add ${k.id}`}
            onClick={() => set({ add: [k] })}
          >
            +
          </button>
        ))}
      </fieldset>
      {stays && (
        <p role="status" className="text-[11px]">
          {stays}
        </p>
      )}
    </Slide>
  );
}

/**
 * Configuration: the preset, the board's keys, and how the layout's one-shot layers and keys end, a
 * card each. Which keys are space and shift is not set here: they are the keys that type a space and
 * shift. How a capital and a doubled letter are typed is in Typing paths.
 */
export function ConfigurationPanel({ state, send }: PanelProps) {
  const { layout } = state;
  const preset = 'preset' in layout.geometry ? layout.geometry.preset : 'custom';
  return (
    <div className="space-y-2 min-w-0">
      <Carousel label="Configuration">
        <Slide className="lb-slide-wide space-y-1.5">
          <label className="block space-y-1.5">
            <span className="lb-slide-title block">Preset</span>
            <select
              aria-label="Physical layout preset"
              className="select select-sm select-bordered w-full"
              value={preset}
              onChange={(e) =>
                send({
                  type: 'edit',
                  edit: {
                    kind: 'setGeometry',
                    geometry: {
                      preset: e.target.value,
                      // The stagger chosen for the columns stays, on a board that has columns.
                      ...('preset' in layout.geometry && layout.geometry.columnOffsets
                        ? { columnOffsets: layout.geometry.columnOffsets }
                        : {}),
                    },
                  },
                })
              }
            >
              {GEOMETRY_PRESET_IDS.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
              {preset === 'custom' && (
                <option value="custom" disabled>
                  custom
                </option>
              )}
            </select>
            <span className="block text-[11px] opacity-60">
              Another preset keeps every key that does something, and is refused if it would lose
              one.
            </span>
          </label>
        </Slide>

        <GeometryBoard state={state} send={send} />
        <OneShotDefaults which="sl" title="One-shot layers" state={state} send={send} />
        <OneShotDefaults which="sk" title="One-shot keys" state={state} send={send} />
      </Carousel>
      <CarouselHint>
        Tap a key to take it away, or a + to add one. A key can go only when it is Transparent or
        None on every layer and nothing else uses it. The one-shot cards say how the layout's
        one-shots end.
      </CarouselHint>
    </div>
  );
}

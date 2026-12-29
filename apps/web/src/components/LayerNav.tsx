import type { LayerColor } from '@layerbench/core';
import { type PointerEvent, useEffect, useRef, useState, type WheelEvent } from 'react';
import { layerColourOf } from './layer-colour.js';
import { STEP_NAME, StepNav } from './StepNav.js';
import { useSwipe } from './use-swipe.js';

export interface NavLayer {
  idx: number;
  id: string;
  name: string;
  color?: LayerColor;
}

export interface LayerNavProps {
  layers: readonly NavLayer[];
  /** The `idx` of the layer shown. */
  active: number;
  onSelect: (idx: number) => void;
  /** Lets the name be changed where it stands: double-click it, press F2 on it, or hold a finger on it. */
  onRename?: (id: string, name: string) => void;
  /** What the navigator is called, for a page that shows the layers of more than one layout. */
  label?: string;
  className?: string;
}

/** How long a finger rests on the name before it is renamed rather than left alone. */
const LONG_PRESS_MS = 550;

/**
 * Layer selection, the same on every page that shows a board: ‹ and › step through the layers, a
 * counter says where it is, and the layer's name is written in its colour. Arrow keys step too, and
 * `useLayerSwipe` lets a finger do it on the board itself. A layout with one layer shows only its
 * name. The layers do not wrap round: the first has nothing before it.
 */
export function LayerNav({
  layers,
  active,
  onSelect,
  onRename,
  label = 'Layers',
  className = '',
}: LayerNavProps) {
  /** The id of the layer being renamed. */
  const [renaming, setRenaming] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const name = useRef<HTMLButtonElement>(null);
  const press = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointer = useRef('mouse');
  /** Enter, Escape and the blur that follows either must settle one rename, not two. */
  const settled = useRef(false);

  useEffect(() => {
    if (renaming === null) return;
    settled.current = false;
    field.current?.focus();
    field.current?.select();
  }, [renaming]);
  useEffect(
    () => () => {
      if (press.current) clearTimeout(press.current);
    },
    [],
  );

  const found = layers.findIndex((l) => l.idx === active);
  const at = found < 0 ? 0 : found;
  const layer = layers[at];
  // The board can turn while a name is being typed, as it does with a word playing: the field then
  // belongs to a layer no longer shown, and would rename the wrong one.
  useEffect(() => {
    if (renaming !== null && renaming !== layer?.id) setRenaming(null);
  }, [renaming, layer?.id]);
  if (!layer) return null;
  const colour = layerColourOf(layer.idx, layer.color);

  const step = (delta: number) => {
    const next = layers[at + delta];
    if (next) onSelect(next.idx);
  };
  const cancelPress = () => {
    if (press.current) clearTimeout(press.current);
    press.current = null;
  };
  const finish = (value: string | null) => {
    if (settled.current) return;
    settled.current = true;
    setRenaming(null);
    if (value !== null) onRename?.(layer.id, value);
    // The name comes back where the field was; focus goes with it, so the keyboard is not lost.
    requestAnimationFrame(() => name.current?.focus());
  };

  const nameStyle = colour ? { color: colour } : undefined;

  return (
    <StepNav
      label={label}
      what="layer"
      at={at}
      count={layers.length}
      onStep={step}
      slotTestId="layer-name-slot"
      className={className}
    >
      {renaming === layer.id ? (
        <input
          ref={field}
          aria-label={`Rename ${layer.name}`}
          className="input input-xs w-full max-w-28"
          defaultValue={layer.name}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              finish(e.currentTarget.value);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              finish(null);
            }
          }}
          onBlur={(e) => finish(e.currentTarget.value)}
        />
      ) : onRename ? (
        <button
          ref={name}
          type="button"
          className={`${STEP_NAME} cursor-text rounded px-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--lb-ring)]`}
          style={nameStyle}
          // The name may be cut short: the tooltip has it whole.
          title={`${layer.name}: double-click or press F2 to rename`}
          // Enter and Space reach here with no pointer (detail 0): they are the keyboard's way in.
          onClick={(e) => e.detail === 0 && setRenaming(layer.id)}
          onDoubleClick={() => setRenaming(layer.id)}
          onPointerDown={(e: PointerEvent<HTMLButtonElement>) => {
            pointer.current = e.pointerType;
            if (e.pointerType !== 'touch') return;
            cancelPress();
            press.current = setTimeout(() => setRenaming(layer.id), LONG_PRESS_MS);
          }}
          onPointerUp={cancelPress}
          onPointerLeave={cancelPress}
          onPointerCancel={cancelPress}
          // A finger held on the name would otherwise also open the browser's menu for it.
          onContextMenu={(e) => {
            if (pointer.current === 'touch') e.preventDefault();
          }}
          onKeyDown={(e) => {
            if (e.key === 'F2') {
              e.preventDefault();
              setRenaming(layer.id);
            }
          }}
        >
          {layer.name}
        </button>
      ) : (
        <span className={STEP_NAME} style={nameStyle} title={layer.name}>
          {layer.name}
        </span>
      )}
    </StepNav>
  );
}

/** Wheel events this close together are one trackpad swipe, inertia and all. */
const WHEEL_GESTURE_GAP_MS = 200;
const WHEEL_MIN_PX = 30;

/**
 * Props for the element holding a board, so a swipe on it changes layer: a quick horizontal swipe
 * of a finger (`useSwipe`), or a sideways scroll on a trackpad. A finger that rests on a key first
 * is dragging it, and one that panned the board is not swiping, so on a board wider than the screen
 * only a swipe from its edge turns the layer. Vertical scrolling is never touched.
 */
export function useLayerSwipe(
  layers: readonly { idx: number }[],
  active: number,
  onSelect: (idx: number) => void,
  /** Whether a finger resting on a key drags it, which a swipe starting on a key must not be. */
  draggable = false,
) {
  const lastWheel = useRef(Number.NEGATIVE_INFINITY);
  const found = layers.findIndex((l) => l.idx === active);
  const at = found < 0 ? 0 : found;

  const step = (delta: number) => {
    const next = layers[at + delta];
    if (next) onSelect(next.idx);
  };
  const swipe = useSwipe(step, { draggable });

  return {
    ...swipe,
    onWheel(e: WheelEvent<HTMLElement>) {
      if (Math.abs(e.deltaX) < WHEEL_MIN_PX || Math.abs(e.deltaX) < Math.abs(e.deltaY)) return;
      const now = performance.now();
      const gap = now - lastWheel.current;
      lastWheel.current = now;
      if (gap < WHEEL_GESTURE_GAP_MS) return;
      step(e.deltaX > 0 ? 1 : -1);
    },
  };
}

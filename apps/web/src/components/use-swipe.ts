import { type TouchEvent, useRef } from 'react';
import { TOUCH_HOLD_MS } from './use-key-drag.js';

/** How far a finger must travel sideways, and how much more than it travels up or down. */
const SWIPE_MIN_PX = 48;
const SWIPE_STRAIGHTNESS = 1.5;
/** A swipe is quick; a finger resting longer on a key is on its way to dragging it. */
const SWIPE_MAX_MS = 800;

/** The boxes between a touch and the element swiped that scroll sideways, as they stand. */
function scrollBoxes(from: EventTarget, root: Element): [Element, number][] {
  const boxes: [Element, number][] = [];
  for (let el = from instanceof Element ? from : null; el; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth && /auto|scroll/.test(getComputedStyle(el).overflowX)) {
      boxes.push([el, el.scrollLeft]);
    }
    if (el === root) break;
  }
  return boxes;
}

/**
 * Props for an element a finger swipes sideways: `onSwipe` is told 1 for a swipe to the left, which
 * brings what is next, and -1 for one to the right. A swipe is quick and mostly horizontal. A
 * gesture that panned or scrolled something inside the element is not one, so on a box wider than
 * the screen the finger pans first and only a swipe from its edge counts; nor is one of two fingers.
 * Touch events are only listened to, so the page scrolls and a board pans as ever.
 */
export function useSwipe(
  onSwipe: (direction: 1 | -1) => void,
  {
    draggable = false,
    ignores,
  }: {
    /** Whether a finger resting on a key drags it, which a swipe starting on a key must not be. */
    draggable?: boolean;
    /** Whether a touch that starts there is for something else. */
    ignores?: (target: Element) => boolean;
  } = {},
) {
  const start = useRef<{
    x: number;
    y: number;
    at: number;
    onKey: boolean;
    boxes: [Element, number][];
  } | null>(null);
  const scrolled = useRef(false);

  return {
    onTouchStart(e: TouchEvent<HTMLElement>) {
      const t = e.touches[0];
      // A second finger makes it a pinch, or a pan with two.
      if (e.touches.length !== 1 || !t || (e.target instanceof Element && ignores?.(e.target))) {
        start.current = null;
        return;
      }
      scrolled.current = false;
      start.current = {
        x: t.clientX,
        y: t.clientY,
        at: performance.now(),
        onKey: draggable && e.target instanceof Element && e.target.closest('g[data-key]') !== null,
        boxes: scrollBoxes(e.target, e.currentTarget),
      };
    },
    onTouchMove(e: TouchEvent<HTMLElement>) {
      // The other finger may have come down outside the element, which hears nothing of it there.
      if (e.touches.length > 1) start.current = null;
    },
    onTouchEnd(e: TouchEvent<HTMLElement>) {
      const s = start.current;
      start.current = null;
      const t = e.changedTouches[0];
      // A box that panned under the finger was the finger's work, not a swipe.
      if (!s || !t || scrolled.current || s.boxes.some(([box, left]) => box.scrollLeft !== left)) {
        return;
      }
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < SWIPE_STRAIGHTNESS * Math.abs(dy)) return;
      if (performance.now() - s.at > (s.onKey ? TOUCH_HOLD_MS : SWIPE_MAX_MS)) return;
      onSwipe(dx < 0 ? 1 : -1);
    },
    onTouchCancel() {
      start.current = null;
    },
    onScrollCapture() {
      scrolled.current = true;
    },
  };
}

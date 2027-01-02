import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

/** What the reader doing anything else is: any of these gives the page back to them. */
const TAKEN_OVER = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'resize'] as const;

/** Less than this is the browser's rounding, not a card that moved. */
const NEGLIGIBLE = 0.5;

/** The window moved this far from where the hold left it: the reader scrolled it, not the hold. */
const SCROLLED_AWAY = 1;

/** The bottom of the page's scroll range. A page shorter than the viewport has no bottom of its
 * own: the window clamps to 0 there. */
function bottom(): number {
  return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
}

/**
 * How far from `bottom()` the browser may clamp the window. The page's height and the viewport's
 * are each rounded on their own, and zoomed out the window snaps to device pixels wider than a CSS
 * pixel: the larger of the two pixels, and the browser's rounding on top.
 */
function clampSlack(): number {
  return Math.max(1, 1 / window.devicePixelRatio) + NEGLIGIBLE;
}

interface Held {
  card: HTMLElement;
  /** Where the card's top was on the screen when it was held, which is where it is kept. */
  top: number;
}

/**
 * Keeps one card where it is on the screen while the list around it is ranked again. A language
 * chip puts the Library on another text, and the list is then sorted more than once: at once from
 * what is known of that text, then as each layout's score lands, then when those whose numbers
 * changed move together. The card whose chip was pressed is in a new place each time, and the page
 * would stay at the scroll it had; so after every render of the host the window is scrolled by the
 * distance the card has moved, before the browser paints. Held cards are compared with the place
 * they were first seen in, never the last one, so a page too short to scroll all the way catches up
 * when a later render makes room.
 *
 * It lasts until the reader takes the page back or presses another chip. Taking it back is a wheel,
 * a tap, a key, a resize, or the window being anywhere but where the hold left it (a dragged
 * scrollbar, Find in page, a link to an anchor: scrolling that fires none of the others). It holds
 * the card's height on the screen only: in a grid of columns, a card that is ranked into another
 * column moves sideways.
 *
 * While a card is held the browser's own scroll anchoring is off for the page. It follows some card
 * across the reorder to keep it still, which is a different card than the held one, and the two
 * would fight. The hold keeps the card still itself, so the page has no need of it; it is on again
 * when the hold ends.
 *
 * @returns `hold`, called with the card before the ranking changes; `null` lets go.
 */
export function useHoldPlace(): (card: HTMLElement | null) => void {
  const held = useRef<Held | null>(null);
  const stop = useRef<(() => void) | null>(null);
  /** Where the window was when the hold last left it: a scroll to anywhere else is the reader's. */
  const left = useRef(0);
  /** The bottom of the page's scroll range when the window was last left where it is: a range
   * that has shrunk since tells the browser's clamp from a scroll of the reader's own. */
  const range = useRef(0);

  const release = useCallback(() => {
    held.current = null;
    stop.current?.();
    stop.current = null;
  }, []);

  /** Settles a scroll since the last notice: the browser's clamp is accepted as the place the
   * window is, the reader's lets go of the hold.
   *
   * A scroll more than `SCROLLED_AWAY` from the last accepted one is the reader's, and releases —
   * unless it is a clamp: the page shrank between the two scrolls (the old range above the new,
   * and the window past where it can now reach), the window moved upward, and it ended within
   * `clampSlack()` of the new bottom. An alert unmounting above the held card shrinks the page,
   * and the browser clamps the window at the new bottom with no input from the reader: that scroll
   * is the browser's, not the reader's, so the hold stays, and takes the clamp's place — however
   * far within that slack the window ends — as the one it left the window at.
   *
   * A scroll at the accepted one is no scroll of anyone's: the observed range is refreshed to what
   * the page can now reach, unless the window is beyond that — a shrink the browser has not clamped
   * yet — and the old, larger range is kept, so a scroll event after the clamp still sees the
   * shrink and accepts it.
   *
   * @returns `false` when the scroll was the reader's and the hold has let go.
   */
  const reconcile = useCallback((): boolean => {
    const y = window.scrollY;
    const max = bottom();
    if (Math.abs(y - left.current) > SCROLLED_AWAY) {
      if (
        y < left.current &&
        max < range.current &&
        left.current > max &&
        Math.abs(y - max) <= clampSlack()
      ) {
        left.current = y;
        range.current = max;
        return true;
      }
      release();
      return false;
    }
    if (y <= max) range.current = max;
    return true;
  }, [release]);

  /** Brings the held card back to where the hold left it on the screen, and reads back where the
   * window stopped: a window at the end of its range stops short of it. */
  const keep = useCallback(() => {
    const now = held.current;
    if (now === null) return;
    if (!now.card.isConnected) {
      release();
      return;
    }
    // Settle any scroll since the last notice first: a clamp's is accepted as the place the window
    // is, and a scroll of the reader's has already let go of the hold.
    if (!reconcile()) return;
    const moved = now.card.getBoundingClientRect().top - now.top;
    if (Math.abs(moved) < NEGLIGIBLE) return;
    // Instantly, whatever the page's scroll-behavior: a smooth scroll would show the jump.
    window.scrollTo({ left: window.scrollX, top: window.scrollY + moved, behavior: 'instant' });
    // Read back, not the `top` asked for: a window at the end of its range stops short of it.
    left.current = window.scrollY;
    range.current = bottom();
  }, [release, reconcile]);

  const hold = useCallback(
    (card: HTMLElement | null) => {
      release();
      if (card === null) return;
      held.current = { card, top: card.getBoundingClientRect().top };
      left.current = window.scrollY;
      range.current = bottom();

      const onScroll = () => {
        reconcile();
      };
      // A press fires `pointerdown` before its `click`, so pressing a chip on another card lets go
      // of this one first and then holds that one.
      for (const type of TAKEN_OVER) window.addEventListener(type, release, { passive: true });
      window.addEventListener('scroll', onScroll, { passive: true });

      const root = document.documentElement.style;
      const anchoring = root.getPropertyValue('overflow-anchor');
      root.setProperty('overflow-anchor', 'none');

      // A render of the host is not the only way the card moves: the page can change height
      // around it with none. The shell's `StillWorking` alert mounts and unmounts above the
      // library, moving the card under it. The browser reports that as a resize of the body,
      // after layout and before paint, so the same correction runs on that notice too. An
      // environment without it is left to the host's own renders.
      let observer: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(keep);
        observer.observe(document.body);
      }

      // ResizeObserver runs after animation-frame callbacks. Watch the shell's child list too,
      // so an alert appearing beside `main` is corrected before those callbacks measure the card.
      // A card outside `main` is left to resize notices and the host's own renders.
      const around = card.closest('main')?.parentElement ?? null;
      let mutations: MutationObserver | null = null;
      if (around !== null && typeof MutationObserver !== 'undefined') {
        mutations = new MutationObserver(keep);
        mutations.observe(around, { childList: true });
      }

      stop.current = () => {
        for (const type of TAKEN_OVER) window.removeEventListener(type, release);
        window.removeEventListener('scroll', onScroll);
        observer?.disconnect();
        mutations?.disconnect();
        if (anchoring === '') root.removeProperty('overflow-anchor');
        else root.setProperty('overflow-anchor', anchoring);
      };
    },
    [release, keep, reconcile],
  );

  // Every commit of the host, with no dependencies: a re-sort and a card changing its height are
  // both a render, and neither can be told from the other here.
  useLayoutEffect(() => {
    keep();
  });

  useEffect(() => release, [release]);

  return hold;
}

import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useHoldPlace } from './hold-place.js';

/**
 * A page that scrolls: `scrollY` is where the window is, and a card at `at` in the page is on the
 * screen at `at - scrollY`. `scrollTo` moves the window the way a browser does, never above the top.
 */
function page() {
  const state = { scrollY: 0 };
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => state.scrollY });
  Object.defineProperty(window, 'scrollX', { configurable: true, get: () => 0 });
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(((options: ScrollToOptions) => {
    state.scrollY = Math.max(0, options.top ?? 0);
  }) as typeof window.scrollTo);
  /** A card in the document, `at` far down the page. */
  function card(at: number) {
    const el = document.createElement('article');
    const place = { at };
    el.getBoundingClientRect = () => ({ top: place.at - state.scrollY }) as DOMRect;
    document.body.append(el);
    return Object.assign(el, { place });
  }
  return { state, scrollTo, card };
}

/** Stands in for the browser's ResizeObserver, which jsdom does not have: `fire` delivers a
 * resize the way the browser does, after layout and before paint. */
class StubResizeObserver {
  static instances: StubResizeObserver[] = [];
  readonly targets: Element[] = [];
  disconnected = false;
  private readonly callback: ResizeObserverCallback;
  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    StubResizeObserver.instances.push(this);
  }
  observe(target: Element): void {
    this.targets.push(target);
  }
  unobserve(target: Element): void {
    const at = this.targets.indexOf(target);
    if (at !== -1) this.targets.splice(at, 1);
  }
  disconnect(): void {
    this.disconnected = true;
    this.targets.length = 0;
  }
  fire(): void {
    this.callback([], this as unknown as ResizeObserver);
  }
}

/** The one made most recently. */
const lastObserver = () => StubResizeObserver.instances[StubResizeObserver.instances.length - 1];

let world: ReturnType<typeof page>;
const own = {
  scrollY: Object.getOwnPropertyDescriptor(window, 'scrollY'),
  scrollX: Object.getOwnPropertyDescriptor(window, 'scrollX'),
};

beforeEach(() => {
  world = page();
});

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  document.documentElement.style.removeProperty('overflow-anchor');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  // Back to jsdom's own: the properties above were defined on the window itself.
  for (const name of ['scrollY', 'scrollX'] as const) {
    const was = own[name];
    if (was) Object.defineProperty(window, name, was);
    else Reflect.deleteProperty(window, name);
  }
});

describe('a card held in place while the list is sorted again', () => {
  it('does nothing with no card held', () => {
    const { rerender } = renderHook(() => useHoldPlace());
    rerender();
    expect(world.scrollTo).not.toHaveBeenCalled();
  });

  it('scrolls the window by the distance the card moved, at once', () => {
    const card = world.card(200);
    const { result, rerender } = renderHook(() => useHoldPlace());
    result.current(card);
    expect(world.scrollTo).not.toHaveBeenCalled();

    card.place.at = 520;
    rerender();
    expect(world.scrollTo).toHaveBeenCalledTimes(1);
    expect(world.scrollTo).toHaveBeenLastCalledWith({ left: 0, top: 320, behavior: 'instant' });
    // On the screen where it was: 520 - 320.
    expect(card.getBoundingClientRect().top).toBe(200);

    // Nothing moved since: nothing to do.
    rerender();
    expect(world.scrollTo).toHaveBeenCalledTimes(1);
  });

  it('follows the card through every re-sort, as scores land', () => {
    const card = world.card(300);
    const { result, rerender } = renderHook(() => useHoldPlace());
    result.current(card);
    for (const at of [900, 120, 640, 300]) {
      card.place.at = at;
      rerender();
      expect(card.getBoundingClientRect().top).toBe(at === 120 ? 120 : 300);
    }
  });

  it('keeps the place it was first seen in, so a page too short to scroll catches up later', () => {
    const card = world.card(200);
    const { result, rerender } = renderHook(() => useHoldPlace());
    result.current(card);

    // Ranked above where the page can scroll to: the window stops at the top.
    card.place.at = 100;
    rerender();
    expect(world.state.scrollY).toBe(0);
    expect(card.getBoundingClientRect().top).toBe(100);

    // Ranked lower again: it is brought back to where it was, not to where it had got to.
    card.place.at = 400;
    rerender();
    expect(world.state.scrollY).toBe(200);
    expect(card.getBoundingClientRect().top).toBe(200);
  });

  it('leaves a card that moved less than a pixel', () => {
    const card = world.card(200);
    const { result, rerender } = renderHook(() => useHoldPlace());
    result.current(card);
    card.place.at = 200.4;
    rerender();
    expect(world.scrollTo).not.toHaveBeenCalled();
  });

  it('measures from where the window is, not from the top of the page', () => {
    world.state.scrollY = 1000;
    const card = world.card(1200);
    const { result, rerender } = renderHook(() => useHoldPlace());
    result.current(card);
    card.place.at = 1500;
    rerender();
    expect(world.scrollTo).toHaveBeenLastCalledWith({ left: 0, top: 1300, behavior: 'instant' });
  });

  it.each(['wheel', 'touchstart', 'pointerdown', 'keydown', 'resize'])(
    'lets go when the reader takes the page back: %s',
    (type) => {
      const card = world.card(200);
      const { result, rerender } = renderHook(() => useHoldPlace());
      result.current(card);
      window.dispatchEvent(new Event(type));

      card.place.at = 520;
      rerender();
      expect(world.scrollTo).not.toHaveBeenCalled();
    },
  );

  it('lets go when the window is scrolled to anywhere but where the hold left it', () => {
    const card = world.card(200);
    const { result, rerender } = renderHook(() => useHoldPlace());
    result.current(card);

    // A dragged scrollbar, Find in page, a link to an anchor: no wheel, tap or key.
    world.state.scrollY = 500;
    window.dispatchEvent(new Event('scroll'));

    card.place.at = 900;
    rerender();
    expect(world.scrollTo).not.toHaveBeenCalled();
  });

  it('keeps holding through the scroll it made itself', () => {
    const card = world.card(200);
    const { result, rerender } = renderHook(() => useHoldPlace());
    result.current(card);

    card.place.at = 520;
    rerender();
    // The browser reports the scroll the hold made, a frame later.
    window.dispatchEvent(new Event('scroll'));

    card.place.at = 700;
    rerender();
    expect(world.scrollTo).toHaveBeenCalledTimes(2);
    expect(world.scrollTo).toHaveBeenLastCalledWith({ left: 0, top: 500, behavior: 'instant' });
  });

  it('keeps holding when the window stopped short of where it was sent', () => {
    const card = world.card(200);
    const { result, rerender } = renderHook(() => useHoldPlace());
    result.current(card);

    // Ranked above the top of the page: the window is sent to -100 and stops at 0.
    card.place.at = 100;
    rerender();
    window.dispatchEvent(new Event('scroll'));

    card.place.at = 400;
    rerender();
    expect(world.state.scrollY).toBe(200);
    expect(card.getBoundingClientRect().top).toBe(200);
  });

  it("turns the browser's scroll anchoring off while a card is held, and back on after", () => {
    const root = document.documentElement.style;
    const card = world.card(200);
    const { result } = renderHook(() => useHoldPlace());
    expect(root.getPropertyValue('overflow-anchor')).toBe('');

    result.current(card);
    expect(root.getPropertyValue('overflow-anchor')).toBe('none');

    window.dispatchEvent(new Event('wheel'));
    expect(root.getPropertyValue('overflow-anchor')).toBe('');
  });

  it('gives the page back the anchoring it had, when the hold ends any way', () => {
    const root = document.documentElement.style;
    root.setProperty('overflow-anchor', 'auto');
    const first = world.card(200);
    const second = world.card(700);
    const { result, unmount } = renderHook(() => useHoldPlace());

    // Holding another card while one is held does not keep the first one's 'none' as the original.
    result.current(first);
    result.current(second);
    expect(root.getPropertyValue('overflow-anchor')).toBe('none');
    result.current(null);
    expect(root.getPropertyValue('overflow-anchor')).toBe('auto');

    result.current(first);
    unmount();
    expect(root.getPropertyValue('overflow-anchor')).toBe('auto');
  });

  it('holds the card of the chip pressed last, not the one before', () => {
    const first = world.card(200);
    const second = world.card(700);
    const { result, rerender } = renderHook(() => useHoldPlace());
    result.current(first);
    result.current(second);

    first.place.at = 900;
    rerender();
    expect(world.scrollTo).not.toHaveBeenCalled();

    second.place.at = 900;
    rerender();
    expect(world.scrollTo).toHaveBeenLastCalledWith({ left: 0, top: 200, behavior: 'instant' });
  });

  it('lets go when given no card', () => {
    const card = world.card(200);
    const { result, rerender } = renderHook(() => useHoldPlace());
    result.current(card);
    result.current(null);

    card.place.at = 520;
    rerender();
    expect(world.scrollTo).not.toHaveBeenCalled();
  });

  it('lets go of a card the list no longer has', () => {
    const card = world.card(200);
    const { result, rerender } = renderHook(() => useHoldPlace());
    result.current(card);
    card.remove();
    rerender();
    expect(world.scrollTo).not.toHaveBeenCalled();

    // And it is not held again if it comes back.
    document.body.append(card);
    card.place.at = 520;
    rerender();
    expect(world.scrollTo).not.toHaveBeenCalled();
  });

  it('stops listening to the window when the page is left', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const card = world.card(200);
    const { result, unmount } = renderHook(() => useHoldPlace());
    result.current(card);
    unmount();
    const removed = remove.mock.calls.map(([type]) => type);
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'resize', 'scroll']) {
      expect(removed).toContain(type);
    }
  });
});

describe('a card held in place when the page changes height around it, with no render', () => {
  beforeEach(() => {
    StubResizeObserver.instances = [];
    vi.stubGlobal('ResizeObserver', StubResizeObserver);
  });

  it('keeps the card where it was when the body grows and shrinks around it', () => {
    // The shell's `StillWorking` alert mounts above the library: the body grows 62px and the
    // card, below it, is 62px further down the page. No render of the host happens.
    const card = world.card(200);
    const { result } = renderHook(() => useHoldPlace());
    result.current(card);
    const observer = lastObserver();
    expect(observer.targets).toEqual([document.body]);

    card.place.at += 62;
    observer.fire();
    expect(world.scrollTo).toHaveBeenCalledTimes(1);
    expect(world.scrollTo).toHaveBeenLastCalledWith({ left: 0, top: 62, behavior: 'instant' });
    // On the screen where it was.
    expect(card.getBoundingClientRect().top).toBe(200);

    // And when the alert unmounts and the body shrinks back by the same 62px.
    card.place.at -= 62;
    observer.fire();
    expect(world.scrollTo).toHaveBeenCalledTimes(2);
    expect(world.scrollTo).toHaveBeenLastCalledWith({ left: 0, top: 0, behavior: 'instant' });
    expect(card.getBoundingClientRect().top).toBe(200);
  });

  it('stops observing the body when the hold ends', () => {
    const card = world.card(200);
    const { result } = renderHook(() => useHoldPlace());
    result.current(card);
    const observer = lastObserver();

    result.current(null);
    expect(observer.disconnected).toBe(true);

    // A resize that comes late does nothing.
    card.place.at = 520;
    observer.fire();
    expect(world.scrollTo).not.toHaveBeenCalled();
  });

  it('stops observing the body when the reader takes the page back or leaves the page', () => {
    const card = world.card(200);
    const { result, unmount } = renderHook(() => useHoldPlace());
    result.current(card);
    const first = lastObserver();

    window.dispatchEvent(new Event('wheel'));
    expect(first.disconnected).toBe(true);

    // Holding again observes the body again, with the hold of its own.
    result.current(card);
    const second = lastObserver();
    expect(second).not.toBe(first);
    expect(second.disconnected).toBe(false);

    unmount();
    expect(second.disconnected).toBe(true);
  });
});

describe('a card held in place when an alert mounts and unmounts beside the main it is in', () => {
  const original = {
    scrollHeight: Object.getOwnPropertyDescriptor(document.documentElement, 'scrollHeight'),
    innerHeight: Object.getOwnPropertyDescriptor(window, 'innerHeight'),
  };

  afterEach(() => {
    // The stand-ins for the page's own height go away with the tests.
    for (const [target, name] of [
      [document.documentElement, 'scrollHeight'],
      [window, 'innerHeight'],
    ] as const) {
      const was = original[name];
      if (was) Object.defineProperty(target, name, was);
      else Reflect.deleteProperty(target, name);
    }
  });

  /** The page scrolls to `max` at most. */
  function pageHeight(max: number) {
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      value: max + 1000,
    });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1000 });
  }

  /** A card in the shell, on the screen 200px down, with the alert mounted above it. */
  function bottomedOutCard() {
    const { root, main } = shell();
    const card = document.createElement('article');
    const place = { at: 700 };
    card.getBoundingClientRect = () => ({ top: place.at - world.state.scrollY }) as DOMRect;
    const alert = document.createElement('div');
    root.insertBefore(alert, main);
    main.append(card);
    // The window is at the bottom of the page's scroll: the page is 1500 tall and scrolls to 500.
    pageHeight(500);
    world.state.scrollY = 500;
    return { root, main, card, place, alert };
  }

  /** The shell around the library: the `main` the cards are in, and the alert beside it. */
  function shell() {
    const root = document.createElement('div');
    const main = document.createElement('main');
    main.id = 'main';
    root.append(main);
    document.body.append(root);
    return { root, main };
  }

  it('keeps the card where it was when the alert mounts and unmounts, with no render', async () => {
    const { root, main } = shell();
    const card = document.createElement('article');
    const place = { at: 200 };
    card.getBoundingClientRect = () => ({ top: place.at - world.state.scrollY }) as DOMRect;
    main.append(card);

    const { result } = renderHook(() => useHoldPlace());
    result.current(card);

    // The alert mounts above the library: the card is 62px further down the page, and the shell
    // around `main` gains a child. No render of the host happens.
    place.at += 62;
    const alert = document.createElement('div');
    root.insertBefore(alert, main);
    await Promise.resolve();

    expect(world.scrollTo).toHaveBeenCalledTimes(1);
    expect(world.scrollTo).toHaveBeenLastCalledWith({ left: 0, top: 62, behavior: 'instant' });
    // On the screen where it was.
    expect(card.getBoundingClientRect().top).toBe(200);

    // And when the alert unmounts and the card comes back up by the same 62px.
    place.at -= 62;
    alert.remove();
    await Promise.resolve();
    expect(world.scrollTo).toHaveBeenCalledTimes(2);
    expect(world.scrollTo).toHaveBeenLastCalledWith({ left: 0, top: 0, behavior: 'instant' });
    expect(card.getBoundingClientRect().top).toBe(200);

    // The reader takes the page back: a late alert moving the card adjusts nothing.
    window.dispatchEvent(new Event('wheel'));
    place.at = 520;
    const late = document.createElement('div');
    root.appendChild(late);
    await Promise.resolve();
    expect(world.scrollTo).toHaveBeenCalledTimes(2);
    expect(card.getBoundingClientRect().top).toBe(520);
  });

  it('keeps holding when the browser clamps the window at the bottom as the alert unmounts', async () => {
    const { root, main, card, place, alert } = bottomedOutCard();
    const { result, rerender } = renderHook(() => useHoldPlace());
    result.current(card);

    // The alert unmounts: the page shrinks by 62px and the card comes up 62px, and the browser
    // clamps the window at the new bottom of 438 — the card stays on the screen where it was,
    // and the window moves with no input from the reader.
    place.at = 638;
    pageHeight(438);
    world.state.scrollY = 438;
    alert.remove();
    await Promise.resolve();

    // The card is where it was, and the hold moved no window of its own.
    expect(world.scrollTo).not.toHaveBeenCalled();
    expect(card.getBoundingClientRect().top).toBe(200);

    // The browser reports the scroll the clamp made: it is not the reader's, and the hold stays.
    window.dispatchEvent(new Event('scroll'));

    // And the next move is compensated from where the window is now, not from the old bottom.
    root.insertBefore(alert, main);
    place.at = 700;
    pageHeight(500);
    await Promise.resolve();
    expect(world.scrollTo).toHaveBeenLastCalledWith({ left: 0, top: 500, behavior: 'instant' });
    expect(card.getBoundingClientRect().top).toBe(200);

    // A scroll of the reader's own still lets go.
    world.state.scrollY = 100;
    window.dispatchEvent(new Event('scroll'));
    place.at = 999;
    rerender();
    expect(world.scrollTo).toHaveBeenCalledTimes(1);
    expect(card.getBoundingClientRect().top).toBe(899);
  });

  it('keeps holding when the page shrinks below the viewport and the window clamps to 0', async () => {
    const { root, main } = shell();
    const card = document.createElement('article');
    const place = { at: 700 };
    card.getBoundingClientRect = () => ({ top: place.at - world.state.scrollY }) as DOMRect;
    const alert = document.createElement('div');
    root.insertBefore(alert, main);
    main.append(card);
    // The window is scrolled 500 down a page that scrolls to 500.
    pageHeight(500);
    world.state.scrollY = 500;

    const { result, rerender } = renderHook(() => useHoldPlace());
    result.current(card);

    // The alert unmounts and the page shrinks below the viewport: the browser clamps the window
    // at 0, and the card keeps the place it had on the screen.
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      value: 300,
    });
    place.at = 200;
    world.state.scrollY = 0;
    alert.remove();
    await Promise.resolve();

    // The browser reports the clamp's scroll: it is not the reader's, and the hold stays.
    window.dispatchEvent(new Event('scroll'));

    // The page grows back and the card moves down again: it is held to the place it was first
    // seen in, from where the window now is.
    pageHeight(500);
    place.at = 700;
    rerender();
    expect(world.scrollTo).toHaveBeenLastCalledWith({ left: 0, top: 500, behavior: 'instant' });
    expect(card.getBoundingClientRect().top).toBe(200);
  });

  it.each([
    ['observer first', false],
    ['scroll event first', true],
  ])(
    'keeps holding when the window ends a fraction short of the new bottom, %s',
    async (_name, scrollFirst) => {
      const { root, main, card, place, alert } = bottomedOutCard();
      const { result } = renderHook(() => useHoldPlace());
      result.current(card);

      // The alert unmounts and the card comes up 62.4px, and the browser clamps the window at the
      // new bottom of 438 a fraction short of it, at 437.6: the card barely moves, and the window's
      // new place is the clamp's, not the reader's, whichever notice comes first.
      place.at = 637.6;
      pageHeight(438);
      world.state.scrollY = 437.6;
      alert.remove();

      if (scrollFirst) {
        window.dispatchEvent(new Event('scroll'));
        await Promise.resolve();
      } else {
        await Promise.resolve();
        window.dispatchEvent(new Event('scroll'));
      }

      // The page grows back and the card moves down again: it is held to the place it was first seen
      // in, from where the window now is.
      root.insertBefore(alert, main);
      place.at = 700;
      pageHeight(500);
      await Promise.resolve();
      expect(world.scrollTo).toHaveBeenLastCalledWith({ left: 0, top: 500, behavior: 'instant' });
      expect(card.getBoundingClientRect().top).toBeCloseTo(200);
    },
  );

  it.each([
    ['a rerender of the host', false],
    ['a resize notice of the body', true],
  ])(
    'keeps holding when the window ends a fraction short of the new bottom and the page grows back, corrected by %s',
    async (_name, viaObserver) => {
      // The correction comes from the host's render or from the body's ResizeObserver, not from
      // the alert's mutation: the stubbed observer stands in for the browser's.
      StubResizeObserver.instances = [];
      vi.stubGlobal('ResizeObserver', StubResizeObserver);
      const { root, main, card, place, alert } = bottomedOutCard();
      const { result, rerender } = renderHook(() => useHoldPlace());
      result.current(card);
      const observer = lastObserver();
      expect(observer.targets).toEqual([document.body]);

      // The alert unmounts and the card comes up 62.4px, and the browser clamps the window at the
      // new bottom of 438 a fraction short of it, at 437.6. The clamp's scroll comes before any
      // notice of the change: the scroll event is dispatched, and no observer has fired or been
      // awaited yet.
      place.at = 637.6;
      pageHeight(438);
      world.state.scrollY = 437.6;
      alert.remove();
      window.dispatchEvent(new Event('scroll'));

      // The page grows back and the card moves down again: it is held to the place it was first
      // seen in, from where the window now is.
      root.insertBefore(alert, main);
      place.at = 700;
      pageHeight(500);

      if (viaObserver) observer.fire();
      else rerender();
      await Promise.resolve();

      expect(world.scrollTo).toHaveBeenCalledTimes(1);
      expect(world.scrollTo).toHaveBeenLastCalledWith({ left: 0, top: 500, behavior: 'instant' });
      expect(card.getBoundingClientRect().top).toBe(200);
    },
  );

  /** What can be first to notice that the alert has gone and the window was clamped. */
  const NOTICES = [
    'the scroll event',
    "the shell's child list",
    'a resize of the body',
    'a commit of the host',
  ] as const;

  // Chromium rounds the page's height and the viewport's each on its own, and zoomed out snaps the
  // window to device pixels wider than a CSS pixel: the clamp can land either side of the bound.
  it.each(
    NOTICES.flatMap((notice) =>
      [
        { off: 0.9, scale: 1 },
        { off: -0.9, scale: 1 },
        { off: 1.25, scale: 0.8 },
        { off: -1.25, scale: 0.8 },
        { off: 2, scale: 0.5 },
      ].map((rounding) => ({ notice, ...rounding })),
    ),
  )(
    'keeps holding a clamp $off px from the bound at scale $scale, noticed first by $notice',
    async ({ notice, off, scale }) => {
      vi.stubGlobal('devicePixelRatio', scale);
      StubResizeObserver.instances = [];
      vi.stubGlobal('ResizeObserver', StubResizeObserver);
      const { card, place, alert } = bottomedOutCard();
      const { result, rerender } = renderHook(() => useHoldPlace());
      result.current(card);

      // The alert unmounts and the window is clamped: the card stays where it was on the screen.
      place.at = 638 + off;
      pageHeight(438);
      world.state.scrollY = 438 + off;
      alert.remove();
      // All but the child list are told before its notice, which waits for a microtask.
      if (notice === 'the scroll event') window.dispatchEvent(new Event('scroll'));
      if (notice === 'a resize of the body') lastObserver().fire();
      if (notice === 'a commit of the host') rerender();
      await Promise.resolve();
      window.dispatchEvent(new Event('scroll'));

      // Ranked 300px higher: the hold still has the card and brings it back.
      place.at -= 300;
      rerender();
      expect(world.scrollTo).toHaveBeenCalledTimes(1);
      expect(card.getBoundingClientRect().top).toBeCloseTo(200);
    },
  );

  it.each(['wheel', 'touchstart', 'pointerdown', 'keydown', 'resize'])(
    'lets go on input of the reader after a clamp it held through: %s',
    async (input) => {
      const { card, place, alert } = bottomedOutCard();
      const { result, rerender } = renderHook(() => useHoldPlace());
      result.current(card);

      place.at = 638;
      pageHeight(438);
      world.state.scrollY = 438;
      alert.remove();
      await Promise.resolve();
      window.dispatchEvent(new Event('scroll'));
      // Still held: a re-sort is corrected.
      place.at = 538;
      rerender();
      expect(world.scrollTo).toHaveBeenCalledTimes(1);

      window.dispatchEvent(new Event(input));
      place.at = 338;
      rerender();
      expect(world.scrollTo).toHaveBeenCalledTimes(1);
      expect(card.getBoundingClientRect().top).toBe(0);
    },
  );

  it('lets go when the reader scrolls just short of the bottom of a range that has not changed', () => {
    const { card, place } = bottomedOutCard();
    const { result, rerender } = renderHook(() => useHoldPlace());
    result.current(card);

    // 1.4px up: within the slack a clamp is allowed, but the page has not shrunk.
    world.state.scrollY = 498.6;
    window.dispatchEvent(new Event('scroll'));

    place.at = 900;
    rerender();
    expect(world.scrollTo).not.toHaveBeenCalled();
  });

  it('lets go when the window ends well short of a bound that shrank', () => {
    const { card, place } = bottomedOutCard();
    const { result, rerender } = renderHook(() => useHoldPlace());
    result.current(card);

    // The page shrinks to a bottom of 438 and the window is 3px above it: no clamp lands there.
    pageHeight(438);
    world.state.scrollY = 435;
    window.dispatchEvent(new Event('scroll'));

    place.at = 900;
    rerender();
    expect(world.scrollTo).not.toHaveBeenCalled();
  });

  it('lets go when the reader scrolls up from the bottom of a range that has not changed', () => {
    const { card, place } = bottomedOutCard();
    const { result, rerender } = renderHook(() => useHoldPlace());
    result.current(card);

    // The reader drags the window 10px up from the bottom of a range that has not changed: no
    // shrink, so no clamp to accept — a scroll of the reader's own.
    world.state.scrollY = 490;
    window.dispatchEvent(new Event('scroll'));

    place.at = 900;
    rerender();
    expect(world.scrollTo).not.toHaveBeenCalled();
    expect(card.getBoundingClientRect().top).toBe(410);
  });

  it('lets go when the reader scrolls inside a range that grew and shrank again around the hold', () => {
    const { card, place } = bottomedOutCard();
    const { result, rerender } = renderHook(() => useHoldPlace());
    result.current(card);

    // The page grows to a bottom of 560 and shrinks to 520 with no scroll of anyone's: the hold
    // sees the window unchanged and takes the new bottom as the range.
    pageHeight(560);
    rerender();
    pageHeight(520);
    rerender();

    // The reader scrolls to 519.6, inside the new bottom: a scroll of the reader's own, however
    // the range got there.
    world.state.scrollY = 519.6;
    window.dispatchEvent(new Event('scroll'));

    place.at = 999;
    rerender();
    expect(world.scrollTo).not.toHaveBeenCalled();
    expect(card.getBoundingClientRect().top).toBe(479.4);
  });
});

import '@testing-library/jest-dom/vitest';
// jsdom ships no IndexedDB, so custom documents need an in-memory implementation.
import 'fake-indexeddb/auto';
import { cleanup, configure, getConfig } from '@testing-library/react';
import { afterEach } from 'vitest';
import { setCommunitySource } from '../community/community.js';
import { useDraft } from '../state/draft.js';
import { useLibraryName } from '../state/library-name.js';
import { useSession } from '../state/session.js';
import { useToasts } from '../state/toasts.js';

// Vitest runs without global test functions, so the automatic unmount does not register itself.
afterEach(cleanup);
// What one test leaves in this browser's storage (scores, preferences, community layouts) must not
// reach the next. Community layouts are read from GitHub, which no test reaches: each test starts
// with none, unless it gives a source of its own.
const NO_COMMUNITY = async () => ({ layouts: [] });
setCommunitySource(NO_COMMUNITY);
afterEach(() => {
  localStorage.clear();
  setCommunitySource(NO_COMMUNITY);
});
// Nor its messages: a toast stays six seconds, long enough for the next test to find it instead of
// its own, and to see it vanish.
afterEach(() => useToasts.setState({ toasts: [] }));
// Nor which groups of a page it folded or opened: a group that starts folded, and a test that opened
// it must not leave it open for the next, which asserts it starts folded.
afterEach(() => useSession.setState({ collapsedGroups: [], openedGroups: [] }));
// Nor a layout it left in Analyze unsaved, which the next one's links to Analyze would open.
afterEach(() => useDraft.setState({ draft: null, owner: null }));
// The name the Library lists by is kept for the visit, and a test file is one visit.
afterEach(() => useLibraryName.setState({ name: '' }));

/**
 * A query that finds nothing prints the page into its error. A wait retries its query after every
 * change to the page and keeps only the last error, which it prints the page into again when it
 * gives up; printing the Library, two dozen cards of boards, on each retry cost more than the work
 * being waited for. While a wait retries (Testing Library's own flag, not part of its typed API),
 * the error is the message alone.
 */
const printingThePage = getConfig().getElementError;
type RetryFlag = { _disableExpensiveErrorDiagnostics?: boolean };
function retrying(): boolean {
  return (getConfig() as RetryFlag)._disableExpensiveErrorDiagnostics === true;
}

/**
 * What these tests wait for is real work: an analysis running in the test's own thread, or a
 * document going through IndexedDB. Testing Library's one-second default was enough on an idle
 * machine and lost the race on a busy one, failing whichever test happened to be waiting.
 */
configure({
  asyncUtilTimeout: 10_000,
  getElementError(message, container) {
    if (!retrying()) return printingThePage(message, container);
    const error = new Error(message ?? '');
    error.name = 'TestingLibraryElementError';
    return error;
  },
});

/**
 * jsdom gaps the interface relies on. Each one is a browser feature the tests exercise indirectly,
 * so stubbing here keeps the tests about behavior rather than about the environment.
 */

/**
 * Media queries answer as a mouse on a desktop's screen would, by default.
 * `setPointerKind('touch')` makes the same run answer as a finger does, which is a different
 * interface rather than the same one at a different size: a finger cannot hover, and cannot type on
 * a key. `setViewportWidth` answers the queries on width, and the window's own width, for a phone's
 * screen; the layout itself is not drawn.
 */
let pointerKind: 'mouse' | 'touch' = 'mouse';
const DESKTOP_WIDTH = 1024;
let viewportWidth = DESKTOP_WIDTH;

export function setPointerKind(kind: 'mouse' | 'touch'): void {
  pointerKind = kind;
}

export function setViewportWidth(px: number): void {
  viewportWidth = px;
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: px });
}

/** A query on width, `(min-width: 640px)` or `(max-width: 40rem)`, against the viewport set. */
function widthMatches(query: string): boolean | null {
  const m = /\((min|max)-width:\s*([\d.]+)(px|rem)\)/.exec(query);
  if (!m) return null;
  const px = Number(m[2]) * (m[3] === 'rem' ? 16 : 1);
  return m[1] === 'min' ? viewportWidth >= px : viewportWidth <= px;
}

if (!window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    get matches() {
      const width = widthMatches(query);
      if (width !== null) return width;
      return pointerKind === 'touch' && /hover:\s*none|pointer:\s*coarse/.test(query);
    },
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

// Every test starts as a mouse on a desktop's screen unless it says otherwise.
afterEach(() => {
  setPointerKind('mouse');
  setViewportWidth(DESKTOP_WIDTH);
});

// jsdom defines window.scrollTo as a stub that reports "Not implemented" on every call, and the
// router calls it on every render and navigation. Nothing here scrolls, so it is replaced outright:
// not behind a check, as jsdom's stub is already there.
window.scrollTo = (() => {}) as typeof window.scrollTo;

if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}

// jsdom parses <dialog> but does not open it. Toggling `open` is enough for the tests, which are
// about what the dialog contains, not about the browser's focus trap.
if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
}

// Without a layout engine there is nothing under a point; tests that drag say what is.
if (!document.elementFromPoint) {
  document.elementFromPoint = () => null;
}

// jsdom has no layout engine, so pointer capture is a no-op rather than an error.
if (!Element.prototype.setPointerCapture) {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.hasPointerCapture = () => false;
}

// The in-place editor repositions itself when the board resizes; jsdom never resizes anything.
if (typeof ResizeObserver === 'undefined') {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

if (typeof PointerEvent === 'undefined') {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 1;
      this.pointerType = params.pointerType ?? 'mouse';
    }
  }
  (globalThis as { PointerEvent?: unknown }).PointerEvent = PointerEventPolyfill;
}

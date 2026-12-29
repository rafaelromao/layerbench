import { resolve } from 'node:path';
import type { Corpus, CorpusLoader, StorageAdapter } from '@layerbench/core';
import { nodeCorpusLoader } from '@layerbench/core/node';
import { createBrowserHistory, createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { type RenderResult, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { customId } from '../custom/ref.js';
import { AnalysisCore } from '../engine/analysis-core.js';
import { AnalysisClientProvider, CustomCorporaProvider } from '../engine/client-context.js';
import { DirectClient } from '../engine/direct-client.js';
import type { AnalysisClient } from '../engine/protocol.js';
import { type AppRouter, createAppRouter } from '../router.js';
import { useToasts } from '../state/toasts.js';
import { StorageProvider } from '../storage/use-storage.js';
import { decodeInline } from '../url/inline.js';

/**
 * Every toast shown since the last route was rendered, kept after it goes. A toast lasts six
 * seconds; a query over the whole Library, redrawn as each score comes in, can take longer to see
 * it on a slow machine.
 */
const toastsShown: string[] = [];
useToasts.subscribe((s, prev) => {
  for (const t of s.toasts) if (!prev.toasts.some((p) => p.id === t.id)) toastsShown.push(t.text);
});

/** Wait for a toast reading `text` to have been shown, watching the toasts and not the page. */
export async function toastShown(text: RegExp): Promise<void> {
  await waitFor(() => {
    if (!toastsShown.some((t) => text.test(t))) throw new Error(`no toast reads ${text}`);
  });
}

/**
 * The corpora the built site serves, read straight from disk in tests. Resolved from the working
 * directory because a jsdom module has an http URL, not a file one.
 */
export function testCorporaRoot(): string {
  return resolve(process.cwd(), 'public/corpora');
}

/**
 * The custom layout a link opens: `custom:<id>` names it, and once Analyze has it open the link
 * carries it whole, with its id inside. Null for any other layout.
 */
export async function customInLink(search: string): Promise<string | null> {
  const ref = new URLSearchParams(search).get('layout') ?? '';
  const id = customId(ref);
  if (id !== null) return id;
  if (!ref.startsWith('inline:')) return null;
  const decoded = await decodeInline(ref.slice('inline:'.length));
  return decoded.ok ? (decoded.layout.id ?? null) : null;
}

/** The Settings dialog of Analyze or Compare, opened: the text, the rules and the switches. */
export async function openSettings(): Promise<HTMLElement> {
  await userEvent.click(await screen.findByRole('button', { name: 'Settings' }));
  return screen.getByRole('dialog', { name: 'Settings' });
}

/**
 * The corpora, read from disk once for each test file and handed to every engine it makes. Each
 * engine still starts with no report: a test sees its analysis run, as the app's first one does.
 */
const corpora: CorpusLoader = (() => {
  const disk = nodeCorpusLoader(testCorporaRoot());
  const read = new Map<string, Promise<Corpus>>();
  return {
    list: () => disk.list(),
    load(id) {
      let corpus = read.get(id);
      if (!corpus) {
        corpus = disk.load(id);
        read.set(id, corpus);
        corpus.catch(() => read.delete(id));
      }
      return corpus;
    },
  };
})();

export function testClient(): AnalysisClient {
  return new DirectClient(new AnalysisCore(corpora));
}

/**
 * The Library, for a test about something other than ranking. The Library scores every layout it
 * lists; the app does that in a worker, but here the engine shares the test's thread, so the
 * sample stays tiny rather than twenty-odd full analyses competing with the test for the CPU.
 */
export const LIBRARY = '/library?sample=1000';

/**
 * Wait for the Library's line on its ranking — what it is scoring, or what it ranked on — to read
 * `text`. Only that line is watched: the Library redraws every card as each score comes in, and a
 * query over the whole page after each redraw cost several times the scoring itself.
 */
export async function rankingSays(text: RegExp, timeout?: number): Promise<HTMLElement> {
  const line = await screen.findByText(/^(Scoring layouts|Lower is better|Could not score)/);
  return within(line).findByText(text, undefined, { timeout });
}

/**
 * Render the application at a route, with the engine running on the same thread. A worker cannot be
 * constructed under jsdom, and running in-thread also keeps assertions deterministic.
 */
export function renderRoute(
  path: string,
  opts: {
    client?: AnalysisClient;
    storage?: StorageAdapter;
    historyEntries?: string[];
    /** Use the window's own history, which the address bar is, as the memory one never is. */
    browser?: boolean;
  } = {},
): RenderResult & {
  client: AnalysisClient;
  /** The app's router, for what the page cannot show: when it has rendered a location. */
  router: AppRouter;
  currentSearch: () => string;
  currentPath: () => string;
  currentAddress: () => string;
  push: (path: string) => void;
  back: () => void;
  forward: () => void;
  backAndForward: () => void;
  /** Put another storage under the page that is open, as signing in does. */
  swapStorage: (storage: StorageAdapter) => void;
} {
  const client = opts.client ?? testClient();
  toastsShown.length = 0;
  if (opts.browser) window.history.replaceState(null, '', path);
  const history = opts.browser
    ? createBrowserHistory()
    : createMemoryHistory({ initialEntries: opts.historyEntries ?? [path] });
  const router = createAppRouter({
    history,
    basepath: '/',
  });
  const tree = (storage?: StorageAdapter) => (
    <AnalysisClientProvider client={client}>
      <StorageProvider adapter={storage}>
        <CustomCorporaProvider>
          <RouterProvider router={router} />
        </CustomCorporaProvider>
      </StorageProvider>
    </AnalysisClientProvider>
  );
  const result = render(tree(opts.storage));
  // Memory history never touches window.location, so the router is the source of truth for links.
  return {
    ...result,
    client,
    router,
    currentSearch: () => router.state.location.searchStr,
    currentPath: () => router.state.location.pathname,
    currentAddress: () =>
      opts.browser
        ? `${window.location.pathname}${window.location.search}${window.location.hash}`
        : history.location.href,
    push: (next) => history.push(next),
    back: () => history.back(),
    forward: () => history.forward(),
    backAndForward: () => {
      history.back();
      history.forward();
    },
    swapStorage: (storage) => result.rerender(tree(storage)),
  };
}

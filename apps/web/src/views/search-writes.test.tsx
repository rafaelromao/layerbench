import type { ParsedLocation } from '@tanstack/react-router';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { toast } from '../state/toasts.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { RecordingClient } from '../test/recording-client.js';
import { renderRoute, toastShown } from '../test/render.js';
import { addressTooLong } from '../url/address-budget.js';
import type { RawSearch } from '../url/params.js';

/**
 * What a view writes into its own address when a setting changes, and what it does when the address
 * would be too long: the history it leaves, where the page is scrolled, and what it says. Each view
 * is opened after another page, so Back shows whether the write took a new entry or replaced its own.
 */

type Route = 'analyze' | 'compare' | 'library';
type Page = ReturnType<typeof renderRoute>;

const BEFORE = '/guide';

/** The address of `route` with `search`, as the router writes it: keys sorted, values encoded. */
function address(route: Route, search: RawSearch): string {
  const query = new URLSearchParams();
  for (const key of Object.keys(search).sort()) query.set(key, search[key] ?? '');
  return `/${route}?${query}`;
}

/**
 * `search` with a custom rule set named so long that the address only just fits: within a character
 * of the budget, so turning Space on (`&space=1`) takes it over.
 */
function atTheBudget(route: Route, search: RawSearch): RawSearch {
  const withId = (n: number): RawSearch => ({ ...search, rules: `custom:${'r'.repeat(n)}` });
  let n = 8_000;
  while (addressTooLong(route, withId(n), window.location.origin)) n -= 1;
  const fits = withId(n);
  expect(addressTooLong(route, { ...fits, space: '1' }, window.location.origin)).toBe(true);
  return fits;
}

/**
 * Settles once the router has rendered a location `where` accepts. The router resets the scroll on
 * the same event, from a listener of its own made with it, so that reset has been made by then.
 */
function renderedAt(page: Page, where: (location: ParsedLocation) => boolean): Promise<void> {
  return new Promise((resolve) => {
    const stop = page.router.subscribe('onRendered', ({ toLocation }) => {
      if (!where(toLocation)) return;
      stop();
      resolve();
    });
  });
}

/** From now on, each time the window is scrolled to its top: the address the router was at. */
function scrollsToTop(page: Page): string[] {
  const at: string[] = [];
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(((options?: ScrollToOptions) => {
    if (options?.top === 0 && options?.left === 0) at.push(page.router.state.location.href);
  }) as typeof window.scrollTo);
  onTestFinished(() => scrollTo.mockRestore());
  return at;
}

/** The errors the app has shown since this was called, read each time it is asked. */
function errorsShown(): () => string[] {
  const error = vi.spyOn(toast, 'error');
  onTestFinished(() => error.mockRestore());
  return () => error.mock.calls.map(([text]) => text);
}

/**
 * Once every tick queued so far, and the timers due now, have run: a navigation a refusal set off,
 * at once or on a later tick, has reached the router by then.
 */
function settled(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Exactly `text`, as a pattern for `toastShown`. */
function exactly(text: string): RegExp {
  return new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
}

const VIEWS = [
  {
    view: 'Analyze',
    route: 'analyze',
    search: { corpus: 'en-general', layout: 'qwerty', sample: '10000' },
    settings: 'Settings',
    refusal:
      'This change would make the analysis URL too long. Shorten the layout description; the current URL is unchanged.',
  },
  {
    view: 'Compare',
    route: 'compare',
    search: { b: 'colemak', corpus: 'en-general', layout: 'qwerty', sample: '10000' },
    settings: 'Settings',
    refusal:
      'This change would make the shared comparison URL too long. Shorten the layout description; the current comparison is unchanged.',
  },
  {
    view: 'the Library',
    route: 'library',
    search: { corpus: 'en-general', sample: '10000' },
    settings: 'Rank and filter',
    refusal: 'This URL would be too long. Choose a smaller layout.',
  },
] as const satisfies readonly {
  view: string;
  route: Route;
  search: RawSearch;
  settings: string;
  refusal: string;
}[];

/** The Space switch in the view's settings. */
async function spaceSwitch(settings: string): Promise<HTMLElement> {
  await userEvent.click(await screen.findByRole('button', { name: settings }));
  const dialog = await screen.findByRole('dialog', { name: settings });
  return within(dialog).getByRole('checkbox', { name: 'Space' });
}

describe.each(VIEWS)('A setting changed in $view', ({ route, search, settings, refusal }) => {
  it('is written into the address in place, the page left where it was scrolled to', async () => {
    const path = address(route, search);
    const page = renderRoute(path, {
      client: new RecordingClient(),
      storage: new MemoryStorage(),
      historyEntries: [BEFORE, path],
    });
    const space = await spaceSwitch(settings);
    const scrolled = scrollsToTop(page);
    const written = renderedAt(page, (l) => new URLSearchParams(l.searchStr).get('space') === '1');

    await userEvent.click(space);
    await written;
    expect(scrolled.filter((href) => href.includes('space=1'))).toEqual([]);

    page.back();
    await waitFor(() => expect(page.currentPath()).toBe(BEFORE));
  }, 60_000);

  it('is not written when the address would be too long, and says so once', async () => {
    const path = address(route, atTheBudget(route, search));
    const page = renderRoute(path, {
      client: new RecordingClient(),
      storage: new MemoryStorage(),
      historyEntries: [BEFORE, path],
    });
    const space = await spaceSwitch(settings);
    const before = page.currentSearch();
    const errors = errorsShown();

    await userEvent.click(space);
    await toastShown(exactly(refusal));
    expect(errors().filter((text) => text === refusal)).toHaveLength(1);
    await settled();
    expect(page.currentSearch()).toBe(before);

    page.back();
    await waitFor(() => expect(page.currentPath()).toBe(BEFORE));
  }, 60_000);
});

describe('A layout made in the Library, opened in Analyze', () => {
  const REFUSAL = 'This URL would be too long. Choose a smaller layout.';

  async function create(): Promise<void> {
    await userEvent.click(await screen.findByRole('button', { name: 'New layout' }));
    const dialog = screen.getByRole('dialog', { name: 'New layout' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create and edit' }));
  }

  it('opens on a new history entry, at the top of the page', async () => {
    const path = address('library', { corpus: 'en-general', sample: '10000' });
    const page = renderRoute(path, {
      client: new RecordingClient(),
      storage: new MemoryStorage(),
      historyEntries: [BEFORE, path],
    });
    await screen.findByRole('button', { name: 'New layout' });
    const scrolled = scrollsToTop(page);
    const opened = renderedAt(page, (l) => l.pathname === '/analyze');

    await create();
    await opened;
    expect(scrolled.filter((href) => href.startsWith('/analyze'))).not.toEqual([]);

    page.back();
    await waitFor(() => expect(page.currentPath()).toBe('/library'));
  }, 60_000);

  it('stays in the Library when its address would be too long, and says so once', async () => {
    const path = address('library', atTheBudget('library', { corpus: 'en-general' }));
    const page = renderRoute(path, {
      client: new RecordingClient(),
      storage: new MemoryStorage(),
      historyEntries: [BEFORE, path],
    });
    await screen.findByRole('button', { name: 'New layout' });
    const errors = errorsShown();

    await create();
    await toastShown(exactly(REFUSAL));
    expect(errors().filter((text) => text === REFUSAL)).toHaveLength(1);
    await settled();
    expect(page.currentPath()).toBe('/library');
    expect(page.currentSearch()).toBe(new URL(path, window.location.origin).search);
  }, 60_000);
});

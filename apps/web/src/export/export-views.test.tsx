import { bundledLayout, type Layout, toCanonicalJson } from '@layerbench/core';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as auth from '../auth/github-session.js';
import type { AnalysisClient } from '../engine/protocol.js';
import { tabDrafts } from '../layout-session/drafts.js';
import { sharePublication } from '../sharing/publication.js';
import { dragKey, freshStorage, key } from '../test/analyze-editing.js';
import { holdNextCompression } from '../test/held-compression.js';
import { showLayer, shownLayer } from '../test/layers.js';
import { renderRoute, testClient } from '../test/render.js';
import { encodeInline } from '../url/inline.js';
import { inlineRef } from '../url/params.js';

/**
 * The published catalog every link asks for first, but for the next ask a test holds: it starts, and
 * answers only once released, so a test can change the view while a link is still being made.
 */
const catalogHold = vi.hoisted(() => ({ next: null as null | (() => Promise<unknown>) }));
vi.mock('../url/published-catalog.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../url/published-catalog.js')>();
  return {
    ...real,
    publishedCatalog: (...args: Parameters<typeof real.publishedCatalog>) => {
      const held = catalogHold.next;
      catalogHold.next = null;
      return held
        ? (held() as ReturnType<typeof real.publishedCatalog>)
        : real.publishedCatalog(...args);
    },
  };
});

/** Hold the next catalog ask: `started` once it is asked, `release()` lets it answer. */
function holdNextCatalog() {
  let release = () => {};
  let signalStarted = () => {};
  const started = new Promise<void>((resolve) => {
    signalStarted = resolve;
  });
  const mayAnswer = new Promise<void>((resolve) => {
    release = resolve;
  });
  catalogHold.next = async () => {
    signalStarted();
    await mayAnswer;
    const real = await vi.importActual<typeof import('../url/published-catalog.js')>(
      '../url/published-catalog.js',
    );
    return real.publishedCatalog();
  };
  return { started, release };
}

// There is no canvas under jsdom: the PNG is a stand-in, the card is real.
vi.mock('./share-card.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./share-card.js')>();
  return { ...real, renderPng: vi.fn(async () => new Blob(['png'], { type: 'image/png' })) };
});

/**
 * The engine, but for analyses it is told to hold: from `hold()` on, each waits until `release()`.
 * In-thread, an analysis of a small sample lands in a few milliseconds, too soon for a test to see
 * what the page says while it is still being made.
 */
function gatedEngine(): { client: AnalysisClient; hold: () => void; release: () => void } {
  const engine = testClient();
  let holding = false;
  let waiting: (() => void)[] = [];
  const client = new Proxy(engine, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target);
      if (prop === 'analyze') {
        return async (...args: Parameters<AnalysisClient['analyze']>) => {
          if (holding) await new Promise<void>((resolve) => waiting.push(resolve));
          return target.analyze(...args);
        };
      }
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return {
    client,
    hold: () => {
      holding = true;
    },
    release: () => {
      holding = false;
      for (const resolve of waiting) resolve();
      waiting = [];
    },
  };
}

// A draft is this tab's own record; one test's must not be the next one's.
afterEach(() => sessionStorage.clear());

const shareButton = () => screen.getByRole('button', { name: 'Share' });
const dialog = () => screen.getByRole('dialog', { name: 'Share' });

async function openImage(user: ReturnType<typeof userEvent.setup>) {
  await user.click(shareButton());
  await user.click(screen.getByRole('tab', { name: 'Image' }));
  await within(dialog()).findByRole('img', { name: /Preview of the image/ }, { timeout: 25000 });
}

/** The card the dialog previews, as the SVG text it is made of. */
async function previewSvg(): Promise<string> {
  const img = await within(dialog()).findByRole('img', { name: /Preview of the image/ });
  const src = img.getAttribute('src') ?? '';
  return decodeURIComponent(src.slice(src.indexOf(',') + 1));
}

describe('Export image in Analyze', () => {
  it('waits for the layout to be scored, then opens its image with its credits and heat', async () => {
    const user = userEvent.setup();
    renderRoute('/analyze?layout=magic-romak&corpus=en-general&sample=1000&heat=usage', {
      storage: freshStorage(),
    });
    await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
    await waitFor(() => expect(shareButton()).toBeEnabled(), { timeout: 25_000 });

    await openImage(user);
    const svg = await previewSvg();
    expect(svg).toContain('Magic Romak');
    expect(svg).toContain('by Rafael Romão');
    expect(svg).toContain('Usage');
    expect(svg).toContain('% of presses');
    // The page's Summary of the real report, under the board: its captions, in the page's order.
    const captions = [...svg.matchAll(/>(Effort|SFB|SFS|LSB|FSB|HSB|Alt|Rolls)</g)].map(
      (m) => m[1],
    );
    expect(captions.slice(0, 3)).toEqual(['Effort', 'SFB', 'SFS']);
    expect(svg.indexOf('>Effort<')).toBeGreaterThan(svg.indexOf('% of presses'));
    // The layout is as it was opened: no edits to name anyone for.
    expect(within(dialog()).queryByLabelText('Unsaved edits by')).toBeNull();
    expect(svg).not.toContain('Unsaved edits');
  }, 60_000);

  it('is the first layer, with its own heat, whichever layer the board is showing', async () => {
    const user = userEvent.setup();
    renderRoute('/analyze?layout=magic-romak&corpus=en-general&sample=1000', {
      storage: freshStorage(),
    });
    await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
    await showLayer(user, 'Numbers');
    expect(shownLayer()).toBe('Numbers');
    await waitFor(() => expect(shareButton()).toBeEnabled(), { timeout: 25_000 });

    await openImage(user);
    const svg = await previewSvg();
    // The card says it is the base layer, and carries the keys of that layer, not the digits.
    expect(svg).toContain('Alpha 1');
    expect(svg).not.toContain('>Numbers<');
    expect(svg).toContain('>e<');
    expect(svg).not.toContain('>7<');
  }, 60_000);

  it('credits only the author of a layout opened whole from a link that is no draft of this tab', async () => {
    const user = userEvent.setup();
    const qwerty = bundledLayout('qwerty') as Layout;
    const { id: _id, ...rest } = qwerty;
    const link = inlineRef(await encodeInline({ ...rest, name: 'Qwerty, theirs' } as Layout));
    const search = new URLSearchParams({ layout: link });
    renderRoute(`/analyze?${search}&corpus=en-general&sample=1000`, { storage: freshStorage() });
    await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
    await waitFor(() => expect(shareButton()).toBeEnabled(), { timeout: 25_000 });

    await openImage(user);
    // Analyze marks no such layout unsaved either: nothing here was edited by whoever opened it.
    expect(screen.queryByTitle('Unsaved changes', { exact: true })).toBeNull();
    expect(within(dialog()).queryByLabelText('Unsaved edits by')).toBeNull();
    expect(await previewSvg()).toContain('Qwerty, theirs');
  }, 60_000);

  it('asks who made the edits of a layout opened from a link that carries changes not saved', async () => {
    const user = userEvent.setup();
    const storage = freshStorage();
    const mine = { ...(bundledLayout('colemak') as Layout), id: 'mine', name: 'Mine' };
    await storage.put('layouts', 'mine', toCanonicalJson(mine));
    // A link someone sent: Mine with an edit in it, which is not what is saved here.
    const edited = inlineRef(await encodeInline({ ...mine, description: 'edited' }));
    const search = new URLSearchParams({ layout: edited });
    renderRoute(`/analyze?${search}&corpus=en-general&sample=1000`, { storage });
    await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
    await screen.findByTitle('Unsaved changes', { exact: true });
    await waitFor(() => expect(shareButton()).toBeEnabled(), { timeout: 25_000 });

    await openImage(user);
    // Whoever opened the link is the one sharing the image: the field says so, and they can change
    // or clear it.
    expect(within(dialog()).getByLabelText('Unsaved edits by')).toBeInTheDocument();
    expect(await previewSvg()).toContain('Unsaved edits');
  }, 60_000);

  it('draws every layer of the layout once All layers is ticked, each on the page’s heat', async () => {
    const user = userEvent.setup();
    renderRoute('/analyze?layout=magic-romak&corpus=en-general&sample=1000&heat=usage', {
      storage: freshStorage(),
    });
    await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
    await waitFor(() => expect(shareButton()).toBeEnabled(), { timeout: 25_000 });
    await openImage(user);
    // One layer to start: the digits of the Numbers layer are not on it.
    expect(await previewSvg()).not.toContain('>7<');

    await user.click(within(dialog()).getByRole('checkbox', { name: 'All layers' }));
    const names = (bundledLayout('magic-romak') as Layout).layers.map((l) => l.name);
    expect(names.length).toBeGreaterThan(2);
    await waitFor(async () =>
      expect(await previewSvg()).toContain(`${names.length} / ${names.length} · ${names.at(-1)}`),
    );
    const svg = await previewSvg();
    for (const [i, name] of names.entries()) {
      expect(svg).toContain(`${i + 1} / ${names.length} · ${name}`);
    }
    // Each layer's own keys: the Numbers layer's digits are there now.
    expect(svg).toContain('>7<');
    // The Summary is once, after the last layer.
    expect(svg.match(/>Effort</g)).toHaveLength(1);
    expect(svg.indexOf('>Effort<')).toBeGreaterThan(
      svg.indexOf(`${names.length} / ${names.length}`),
    );
  }, 60_000);

  it('asks who made the edits once the layout has changes that are not saved, and names them', async () => {
    const user = userEvent.setup();
    renderRoute('/analyze?layout=qwerty&corpus=en-general&sample=1000', {
      storage: freshStorage(),
    });
    await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });

    key('Key LHM: d').focus();
    await user.keyboard('{Delete}');
    await screen.findByTitle('Unsaved changes', { exact: true });
    // Until the analysis has caught up with the edit, its numbers are not this layout's.
    await waitFor(() => expect(shareButton()).toBeEnabled(), { timeout: 25_000 });

    await openImage(user);
    const field = within(dialog()).getByLabelText('Unsaved edits by');
    await user.type(field, '@someone');
    await waitFor(async () => expect(await previewSvg()).toContain('Unsaved edits by @someone'));
    // The layout's author is still credited, beside the editor.
    expect(await previewSvg()).toContain('unsaved');
  }, 60_000);

  it('holds the image back while the numbers are of the layout before the edit', async () => {
    const user = userEvent.setup();
    const engine = gatedEngine();
    renderRoute('/analyze?layout=qwerty&corpus=en-general&sample=1000', {
      client: engine.client,
      storage: freshStorage(),
    });
    await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
    await waitFor(() => expect(shareButton()).toBeEnabled(), { timeout: 25_000 });

    engine.hold();
    key('Key LHM: d').focus();
    await user.keyboard('{Delete}');
    await user.click(shareButton());
    await user.click(screen.getByRole('tab', { name: 'Image' }));
    expect(screen.getByText(/Waiting for the layout/)).toBeVisible();
    engine.release();
    await previewSvg();
  }, 120_000);
});

describe('Export image in Compare', () => {
  it('shares a link while both scores are pending and then shows the image', async () => {
    const user = userEvent.setup();
    const engine = gatedEngine();
    engine.hold();
    renderRoute('/compare?layout=qwerty&b=magic-romak&corpus=en-general&sample=1000', {
      storage: freshStorage(),
      client: engine.client,
    });
    await screen.findByRole('group', { name: 'Layers of B' }, { timeout: 25000 });
    await user.click(shareButton());
    expect(await screen.findByRole('button', { name: 'Copy link' })).toBeEnabled();
    await user.click(screen.getByRole('tab', { name: 'Image' }));
    expect(screen.getByText(/Waiting for both layouts/)).toBeVisible();
    engine.release();
    await previewSvg();
  }, 60_000);

  it('opens one image of both layouts, each credited, once both are scored', async () => {
    const user = userEvent.setup();
    renderRoute('/compare?layout=qwerty&b=magic-romak&corpus=en-general&sample=1000', {
      storage: freshStorage(),
    });
    await waitFor(() => expect(shareButton()).toBeEnabled(), { timeout: 25_000 });

    await openImage(user);
    const svg = await previewSvg();
    expect(svg).toContain('A · Qwerty');
    expect(svg).toContain('B · Magic Romak');
    expect(svg).toContain('by Rafael Romão');
    expect(svg).toContain('one scale for both layouts');
    // The Summary of each layout, under its own board: Effort once for A and once for B.
    expect(svg.match(/>Effort</g)).toHaveLength(2);
    // Both are bundled layouts as they come: nobody has edits to be named for.
    expect(within(dialog()).queryByLabelText('Unsaved edits by')).toBeNull();
  }, 60_000);

  it('is the same image while the page shows the two swapped', async () => {
    const user = userEvent.setup();
    renderRoute('/compare?layout=qwerty&b=magic-romak&corpus=en-general&sample=1000', {
      storage: freshStorage(),
    });
    await waitFor(() => expect(shareButton()).toBeEnabled(), { timeout: 25_000 });
    // The image says what it was measured on, by its name once the texts are listed.
    await screen.findAllByText(/^English — news/);
    await openImage(user);
    const before = await previewSvg();
    await user.click(within(dialog()).getByRole('button', { name: 'Close' }));

    await user.click(screen.getByRole('button', { name: 'Swap' }));
    await openImage(user);
    expect((await previewSvg()) === before).toBe(true);
    expect(before.indexOf('A · Qwerty')).toBeLessThan(before.indexOf('B · Magic Romak'));
  }, 60_000);

  it('draws both layouts side by side, every layer, once All layers is ticked', async () => {
    const user = userEvent.setup();
    renderRoute('/compare?layout=qwerty&b=magic-romak&corpus=en-general&sample=1000', {
      storage: freshStorage(),
    });
    await waitFor(() => expect(shareButton()).toBeEnabled(), { timeout: 25_000 });
    await openImage(user);
    // One over the other until asked: a card one column wide.
    expect(await previewSvg()).toContain('width="1200"');

    await user.click(within(dialog()).getByRole('checkbox', { name: 'All layers' }));
    await waitFor(async () => expect(await previewSvg()).toContain('5 / 5 · '));
    const svg = await previewSvg();
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(doc.documentElement.getAttribute('width')).toBe('2360');
    // Qwerty's board at the left of its column, Magic Romak's five at the left of theirs.
    const boards = [...doc.getElementsByTagName('svg')].filter(
      (el) => el.hasAttribute('viewBox') && el.hasAttribute('x'),
    );
    expect(boards.filter((b) => b.getAttribute('x') === '48')).toHaveLength(1);
    expect(boards.filter((b) => b.getAttribute('x') === '1208')).toHaveLength(5);
    // The title of each is at the head of its own column, and each has its Summary.
    const title = (content: string) =>
      [...doc.getElementsByTagName('text')].find((t) => t.textContent === content);
    expect(title('A · Qwerty')?.getAttribute('x')).toBe('48');
    expect(title('B · Magic Romak')?.getAttribute('x')).toBe('1208');
    expect(svg.match(/>Effort</g)).toHaveLength(2);
    expect(svg).toContain('one scale for both layouts');
  }, 60_000);

  it('asks who made the edits of a layout carried with changes saved nowhere, and only for that one', async () => {
    const user = userEvent.setup();
    const qwerty = bundledLayout('qwerty') as Layout;
    // The edits of a bundled layout, as Analyze sends them along: carried whole, with no id.
    const { id: _id, ...rest } = qwerty;
    const draft = inlineRef(await encodeInline({ ...rest, name: 'Qwerty, my way' } as Layout));
    // Analyze writes the draft and the tab remembers it, so Compare knows these edits are this tab's.
    tabDrafts().remember(draft, null);
    const search = new URLSearchParams({ layout: draft, b: 'magic-romak' });
    renderRoute(`/compare?${search}&corpus=en-general&sample=1000`, { storage: freshStorage() });
    await waitFor(() => expect(shareButton()).toBeEnabled(), { timeout: 25_000 });

    await openImage(user);
    await user.type(within(dialog()).getByLabelText('Unsaved edits by'), '@someone');
    await waitFor(async () => expect(await previewSvg()).toContain('Unsaved edits by @someone'));
    const svg = await previewSvg();
    expect(svg).toContain('A · Qwerty, my way');
    expect(svg).toContain('B · Magic Romak');
    // One line of it, for A: Magic Romak as it comes is nobody's edit.
    expect(svg.match(/Unsaved edits/g)).toHaveLength(1);
  }, 60_000);

  it('credits only the author of a layout carried whole in a link that is no draft of this tab', async () => {
    const user = userEvent.setup();
    const qwerty = bundledLayout('qwerty') as Layout;
    const { id: _id, ...rest } = qwerty;
    // Someone else's link: the layout whole, with no record in this tab of anyone editing it.
    const link = inlineRef(await encodeInline({ ...rest, name: 'Qwerty, theirs' } as Layout));
    const search = new URLSearchParams({ layout: link, b: 'magic-romak' });
    renderRoute(`/compare?${search}&corpus=en-general&sample=1000`, { storage: freshStorage() });
    await waitFor(() => expect(shareButton()).toBeEnabled(), { timeout: 25_000 });

    await openImage(user);
    expect(within(dialog()).queryByLabelText('Unsaved edits by')).toBeNull();
    expect(await previewSvg()).not.toContain('Unsaved edits');
  }, 60_000);

  it('names the edits of a custom layout carried with changes that are not saved in it', async () => {
    const user = userEvent.setup();
    const storage = freshStorage();
    const mine = { ...(bundledLayout('colemak') as Layout), id: 'mine', name: 'Mine' };
    await storage.put('layouts', 'mine', toCanonicalJson(mine));
    const edited = inlineRef(await encodeInline({ ...mine, description: 'edited' }));
    const search = new URLSearchParams({ layout: edited, b: 'custom:mine' });
    renderRoute(`/compare?${search}&corpus=en-general&sample=1000`, { storage });
    // Both layouts must be scored before exporting, regardless of their navigation references.
    await waitFor(() => expect(shareButton()).toBeEnabled(), { timeout: 25_000 });
    await openImage(user);
    expect(within(dialog()).getByLabelText('Unsaved edits by')).toBeInTheDocument();
    // The saved copy beside it is not an edit.
    expect((await previewSvg()).match(/Unsaved edits/g)).toHaveLength(1);
  }, 60_000);
});

/**
 * The link on the image is the one of the view as the image shows it, asked for at the click:
 * what is edited, chosen or navigated while the link is made leaves the image with no link, never
 * with one of another view.
 */
describe('the link on the exported image', () => {
  const requests = (fetcher: { mock: { calls: unknown[][] } }) =>
    fetcher.mock.calls.filter(([url]) => String(url).includes('/api/share'));
  const tick = async (user: ReturnType<typeof userEvent.setup>) =>
    user.click(await within(dialog()).findByRole('checkbox', { name: 'Include link' }));

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    sharePublication.reset();
    auth.useGitHubSession.setState({ status: 'unknown' });
  });

  /** Signed in, with a stand-in service that answers every request with the same new link. */
  function signedIn() {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    vi.spyOn(auth, 'sharingSession').mockResolvedValue({
      kind: 'ready',
      session: 'sealed',
      accountId: 1,
    });
    return vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(JSON.stringify({ id: 'Ab3dE9' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
  }

  it('prints the regular link of the layer on show with no account and no request', async () => {
    const user = userEvent.setup();
    const fetcher = vi.spyOn(globalThis, 'fetch');
    renderRoute('/analyze?layout=magic-romak&corpus=en-general&sample=1000&layer=1', {
      storage: freshStorage(),
    });
    await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
    await waitFor(() => expect(shareButton()).toBeEnabled(), { timeout: 25_000 });

    await openImage(user);
    // Opening and previewing print and publish nothing.
    expect(await previewSvg()).not.toContain('share=1');
    await tick(user);
    await waitFor(async () =>
      expect(await previewSvg()).toContain('layer=1&amp;layout=magic-romak&amp;share=1'),
    );
    // The layouts and the layer, and none of the settings the page is analysing with.
    expect(await previewSvg()).not.toMatch(/corpus=|sample=|heat=|rules=/);
    expect(requests(fetcher)).toHaveLength(0);
  }, 60_000);

  it('leaves the image without a link when another layer is chosen while its link is made', async () => {
    const user = userEvent.setup();
    const fetcher = signedIn();
    renderRoute('/analyze?layout=magic-romak&corpus=en-general&sample=1000&layer=1', {
      storage: freshStorage(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await waitFor(() => expect(shownLayer()).toBe('Alpha 2'));
    auth.useGitHubSession.setState({ status: 'signed-in' });
    const compression = holdNextCompression();

    await dragKey('LTR', 'LTM');
    await screen.findByText('unsaved');
    await compression.started;
    await waitFor(() => expect(shareButton()).toBeEnabled(), { timeout: 25_000 });
    try {
      await openImage(user);
      await user.click(screen.getByRole('button', { name: 'Next layer' }));
      await waitFor(() => expect(shownLayer()).not.toBe('Alpha 2'));
    } finally {
      compression.release();
    }
    await compression.finished;
    // Never a link of the layer the image is not of, and none made unasked.
    expect(
      await within(screen.getByRole('tabpanel', { name: 'Image' })).findByText(
        /view changed while the image was prepared/,
      ),
    ).toBeInTheDocument();
    expect(within(dialog()).queryByRole('button', { name: 'Create short link' })).toBeNull();
    expect(within(dialog()).queryByRole('checkbox', { name: /Include link/ })).toBeNull();
    expect(requests(fetcher)).toHaveLength(0);
  }, 60_000);

  it('leaves the image without a link when the layout is edited while its link is made', async () => {
    const user = userEvent.setup();
    const fetcher = signedIn();
    renderRoute('/analyze?layout=qwerty&corpus=en-general&sample=1000', {
      storage: freshStorage(),
    });
    await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
    auth.useGitHubSession.setState({ status: 'signed-in' });
    const compression = holdNextCompression();

    key('Key LHM: d').focus();
    await user.keyboard('{Delete}');
    await screen.findByTitle('Unsaved changes', { exact: true });
    await compression.started;
    await waitFor(() => expect(shareButton()).toBeEnabled(), { timeout: 25_000 });
    try {
      await openImage(user);
      // The editor moves on while the link for the first edit is still being written.
      key('Key LHR: s').focus();
      await user.keyboard('{Delete}');
    } finally {
      compression.release();
    }
    await compression.finished;
    expect(
      await within(screen.getByRole('tabpanel', { name: 'Image' })).findByText(
        /view changed while the image was prepared/,
      ),
    ).toBeInTheDocument();
    // Never a link of the layout the image is not of, and none made unasked.
    expect(within(dialog()).queryByRole('button', { name: 'Create short link' })).toBeNull();
    expect(within(dialog()).queryByRole('checkbox', { name: /Include link/ })).toBeNull();
    expect(requests(fetcher)).toHaveLength(0);
    await waitFor(() =>
      expect(within(dialog()).getByRole('button', { name: 'Download PNG' })).toBeEnabled(),
    );
  }, 60_000);
});

describe('the link on the exported comparison', () => {
  afterEach(() => sharePublication.reset());

  const shown = (fetcher: { mock: { calls: unknown[][] } }) =>
    fetcher.mock.calls.filter(([url]) => String(url).includes('/api/share'));

  it('prints the pair as the image shows it, A before B and each on its layer', async () => {
    const user = userEvent.setup();
    const fetcher = vi.spyOn(globalThis, 'fetch');
    renderRoute('/compare?layout=qwerty&b=magic-romak&layerB=1&corpus=en-general&sample=1000', {
      storage: freshStorage(),
    });
    await waitFor(() => expect(shareButton()).toBeEnabled(), { timeout: 25_000 });

    await openImage(user);
    await user.click(await within(dialog()).findByRole('checkbox', { name: 'Include link' }));
    await waitFor(async () =>
      expect(await previewSvg()).toContain(
        'b=magic-romak&amp;layerB=1&amp;layout=qwerty&amp;share=1',
      ),
    );
    expect(await previewSvg()).not.toMatch(/corpus=|sample=|heat=|rules=/);
    expect(shown(fetcher)).toHaveLength(0);
  }, 60_000);

  it('leaves the image without a link when the pair is turned around while its link is made', async () => {
    const user = userEvent.setup();
    const fetcher = vi.spyOn(globalThis, 'fetch');
    const source = renderRoute(
      '/compare?layout=qwerty&b=magic-romak&layerB=1&corpus=en-general&sample=1000',
      { storage: freshStorage() },
    );
    await waitFor(() => expect(shareButton()).toBeEnabled(), { timeout: 25_000 });

    // The link is held while it is made, so the pair can be turned around before it is known.
    const catalog = holdNextCatalog();
    try {
      await openImage(user);
      await catalog.started;
      // The pair is turned around behind the dialog (the address changes, as Back would): the link
      // the click asked for is of a pair the image no longer sits on, so the image carries none.
      source.push('/compare?layout=magic-romak&b=qwerty&layerA=1&corpus=en-general&sample=1000');
    } finally {
      catalog.release();
    }
    expect(
      await within(screen.getByRole('tabpanel', { name: 'Image' })).findByText(
        /view changed while the image was prepared/,
      ),
    ).toBeInTheDocument();
    expect(within(dialog()).queryByRole('checkbox', { name: /Include link/ })).toBeNull();
    expect(await previewSvg()).not.toContain('share=1');
    expect(shown(fetcher)).toHaveLength(0);
  }, 60_000);
});

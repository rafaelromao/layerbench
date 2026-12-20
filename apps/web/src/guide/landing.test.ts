import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { BUNDLED_LAYOUTS } from '@layerbench/core';
import { createMemoryHistory } from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';
import staticRoutes from '../../static-routes.json' with { type: 'json' };
import { contentSecurityPolicy } from '../../vite.config.js';
import { createAppRouter } from '../router.js';
import { parseParams, type RawSearch, toSearch } from '../url/params.js';
import { anchorsOf, parseGuide } from './markdown.js';
import { GUIDE_PAGES, guidePage } from './pages.js';

/**
 * The landing page, `docs/site`, published on its own by `.github/workflows/pages.yml` and served
 * by the dev server at `/about/`. It is hand-written HTML with no build of its own, so this is what
 * keeps it honest: every link lands somewhere real, every image is there at the size the page says,
 * and nothing breaks the policy the page declares.
 */

/** Resolved from the working directory, as the test corpora are: a jsdom module has an http URL. */
const SITE = resolve(process.cwd(), '../../docs/site');
const html = readFileSync(resolve(SITE, 'index.html'), 'utf8');
const page = new DOMParser().parseFromString(html, 'text/html');

const all = (selector: string) => [...page.querySelectorAll(selector)];
const attr = (el: Element, name: string) => el.getAttribute(name) ?? '';

/** Every address the page loads or links to, with the element that holds it. */
const references = [
  ...all('[href]').map((el) => ({ el, url: attr(el, 'href') })),
  ...all('[src]').map((el) => ({ el, url: attr(el, 'src') })),
  ...all('[srcset]').map((el) => ({ el, url: attr(el, 'srcset') })),
];

const isExternal = (url: string) => /^https?:\/\//.test(url);
const isAppLink = (url: string) => url.startsWith('/');
const isLocal = (url: string) => !isExternal(url) && !isAppLink(url) && !url.startsWith('#');

/** The app's route paths, with `$param` segments matching any one segment. */
const router = createAppRouter({ history: createMemoryHistory(), basepath: '/' });
const routes = Object.keys(router.routesByPath).map(
  (path) => new RegExp(`^${path.replace(/\$[^/]+/g, '[^/]+').replace(/\/$/, '')}/?$`),
);

const corpora = new Set(
  (
    JSON.parse(readFileSync(resolve(process.cwd(), 'public/corpora/index.json'), 'utf8')) as {
      id: string;
    }[]
  ).map((c) => c.id),
);
const layouts = new Set(BUNDLED_LAYOUTS.map((l) => l.id));

/** A PNG's pixel size, from its IHDR chunk. */
function pngSize(file: string): { width: number; height: number } {
  const bytes = readFileSync(file);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe('the landing page', () => {
  it('declares a policy that loads nothing from elsewhere, and keeps to it', () => {
    const policy = attr(
      page.querySelector('meta[http-equiv="Content-Security-Policy"]')!,
      'content',
    );
    expect(policy).toContain("default-src 'none'");
    // Only the local preference script is allowed; inline and external scripts remain forbidden.
    expect(policy).toContain("script-src 'self'");
    expect(all('script').map((script) => attr(script, 'src'))).toEqual([
      'assets/analytics-preference.js',
    ]);
    expect(all('script').every((script) => script.textContent?.trim() === '')).toBe(true);
    expect(all('style')).toEqual([]);
    expect(all('[style]').map((el) => el.outerHTML.slice(0, 80))).toEqual([]);
    const loaded = references.filter(({ el }) => el.tagName !== 'A').map(({ url }) => url);
    expect(loaded.filter(isExternal)).toEqual([]);
  });

  it('has every file it refers to', () => {
    for (const { url } of references.filter(({ url }) => isLocal(url))) {
      expect(existsSync(resolve(SITE, url)), url).toBe(true);
    }
  });

  it('declares a share preview with an image served by the landing page', () => {
    const content = (selector: string) => {
      const tags = all(selector);
      expect(tags, selector).toHaveLength(1);
      return attr(tags[0], 'content');
    };
    const description = content('meta[name="description"]');
    expect(page.querySelector('.hero h1')?.textContent?.trim()).toBe(
      'Keyboard layout analyzer for complex keymaps',
    );
    expect(page.title).toBe('LayerBench — Keyboard layout analyzer for complex keymaps');
    expect(content('meta[property="og:title"]')).toBe(
      'LayerBench — Keyboard layout analyzer for complex keymaps',
    );
    expect(content('meta[property="og:description"]')).toBe(description);
    expect(content('meta[property="og:type"]')).toBe('website');
    expect(content('meta[property="og:url"]')).toBe('https://rafaelromao.github.io/layerbench/');
    expect(content('meta[name="twitter:card"]')).toBe('summary_large_image');

    const image = new URL(content('meta[property="og:image"]'));
    expect(image.href).toBe(
      'https://rafaelromao.github.io/layerbench/assets/img/analyze-board-light.png',
    );
    const path = image.pathname.replace('/layerbench/', '');
    const size = pngSize(resolve(SITE, path));
    expect(size.width).toBe(Number(content('meta[property="og:image:width"]')));
    expect(size.height).toBe(Number(content('meta[property="og:image:height"]')));
    expect(content('meta[property="og:image:alt"]')).not.toBe('');
  });

  it('shares its icon with the app, which is published apart from it', () => {
    const app = readFileSync(resolve(process.cwd(), 'public/favicon.svg'), 'utf8');
    expect(app).toBe(readFileSync(resolve(SITE, 'assets/favicon.svg'), 'utf8'));
  });

  it('draws every image at the proportions of the file behind it', () => {
    for (const img of all('img')) {
      const src = attr(img, 'src');
      expect(attr(img, 'alt'), src).not.toBe('');
      const width = Number(attr(img, 'width'));
      const height = Number(attr(img, 'height'));
      // The dark picture beside it must have the same shape, or the page would jump on a switch.
      const files = [
        src,
        ...[...(img.parentElement?.querySelectorAll('source') ?? [])].map((s) => attr(s, 'srcset')),
      ];
      for (const file of files) {
        const size = pngSize(resolve(SITE, file));
        expect(Math.abs(size.width / size.height - width / height), file).toBeLessThan(0.01);
      }
    }
  });

  it('links within itself only to sections that exist', () => {
    for (const { url } of references.filter(({ url }) => url.startsWith('#'))) {
      expect(page.getElementById(url.slice(1)), url).not.toBeNull();
    }
  });

  it('links into the app only to views that exist, with a query the app reads back unchanged', async () => {
    for (const { url } of references.filter(({ url }) => isAppLink(url))) {
      const link = new URL(url, 'https://app.invalid');
      expect(
        routes.some((route) => route.test(link.pathname)),
        url,
      ).toBe(true);
      if (link.pathname.startsWith('/guide')) {
        const slug = link.pathname.replace(/^\/guide\/?/, '');
        const target = guidePage(slug);
        expect(target, url).toBeDefined();
        const hash = link.hash.slice(1);
        if (hash && target) {
          expect(anchorsOf(parseGuide(await target.load())).has(hash), url).toBe(true);
        }
        continue;
      }
      if (link.search === '') continue;
      const { b, ...rest } = Object.fromEntries(link.searchParams) as RawSearch;
      expect(toSearch(parseParams(rest)), url).toEqual(rest);
      for (const id of [rest.layout, b]) if (id) expect(layouts.has(id), url).toBe(true);
      for (const id of [rest.corpus, rest.corpus2]) if (id) expect(corpora.has(id), url).toBe(true);
    }
  });

  it('gives every source of the comparison an address', () => {
    const notes = all('.notes > li');
    expect(notes.length).toBeGreaterThan(0);
    for (const note of notes) {
      const links = [...note.querySelectorAll('a')].map((a) => attr(a, 'href'));
      expect(
        links.some((href) => href.startsWith('https://')),
        note.id,
      ).toBe(true);
    }
    // And every mark in the table points at one of them.
    for (const mark of all('.compare sup a')) {
      expect(page.getElementById(attr(mark, 'href').slice(1)), attr(mark, 'href')).not.toBeNull();
    }
  });

  it('dates the comparison alongside its sources', () => {
    expect(page.querySelector('#compare .section-lede')?.textContent).toMatch(
      /\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December) \d{4}/,
    );
  });

  it('keeps the worked examples and privacy controls outside collapsed details', () => {
    expect(all('.film img')).toHaveLength(4);
    for (const selector of ['.film', '#features', '#privacy', '#analytics-optional']) {
      expect(page.querySelector(selector)?.closest('details')).toBeNull();
    }
  });

  it('names every bundled layout, each opening its analysis', () => {
    const linked = all('.layouts a').map((a) => new URL(attr(a, 'href'), 'https://app.invalid'));
    expect(new Set(linked.map((u) => u.searchParams.get('layout')))).toEqual(layouts);
    expect(all('.layouts-title')[0]?.textContent).toContain(String(layouts.size));
  });

  it("names every host the app's own content security policy allows it to talk to", () => {
    // 'self' is "itself" in the paragraph's prose, not a host named in code, and the sign-in
    // worker's own origin is parameterized and varies by environment, so the page names it in
    // prose too ("that worker"), never as a literal domain; passing no auth origin leaves exactly
    // the fixed hosts the build always allows. Widening the policy is a decision, and must change
    // this test with it, as apps/web/src/import/policy.test.ts already holds the policy itself to.
    const connectSrc = contentSecurityPolicy('')
      .split('; ')
      .find((directive) => directive.startsWith('connect-src '))!
      .split(' ')
      .slice(1);
    const policyHosts = new Set(
      connectSrc.filter((source) => source !== "'self'").map((source) => new URL(source).host),
    );
    const privacy = [...page.querySelectorAll('h3')]
      .find((h3) => h3.textContent === 'Private by default')
      ?.closest('li');
    expect(privacy).not.toBeUndefined();
    const claim = privacy!.querySelector('p:not(.evidence)')!;
    const namedHosts = new Set([...claim.querySelectorAll('code')].map((c) => c.textContent));
    expect(namedHosts).toEqual(policyHosts);
  });
});

describe('the app page', () => {
  const app = new DOMParser().parseFromString(
    readFileSync(resolve(process.cwd(), 'index.html'), 'utf8'),
    'text/html',
  );
  const content = (selector: string) => {
    const tags = [...app.querySelectorAll(selector)];
    expect(tags, selector).toHaveLength(1);
    return attr(tags[0], 'content');
  };

  it('declares a share preview with an image served by the app', () => {
    expect(app.title).toBe('LayerBench — Keyboard layout analyzer for complex keymaps');
    expect(content('meta[name="description"]')).toBe(
      'LayerBench types a text on your keymap the way ZMK would — layers, one-shots, adaptive and repeat keys, combos, macros — and measures the key presses that result.',
    );
    expect(content('meta[property="og:title"]')).toBe(
      'LayerBench — Keyboard layout analyzer for complex keymaps',
    );
    expect(content('meta[property="og:description"]')).toBe(content('meta[name="description"]'));
    expect(content('meta[property="og:type"]')).toBe('website');
    expect(content('meta[property="og:url"]')).toBe('https://layerbench.github.io/');
    expect(content('meta[name="twitter:card"]')).toBe('summary_large_image');

    const image = new URL(content('meta[property="og:image"]'));
    expect(image.href).toBe('https://layerbench.github.io/preview/default.png');
    expect(content('meta[property="og:image:type"]')).toBe('image/png');
    const file = resolve(process.cwd(), 'public', image.pathname.slice(1));
    expect(existsSync(file), image.href).toBe(true);
    const size = pngSize(file);
    expect(size.width).toBe(Number(content('meta[property="og:image:width"]')));
    expect(size.height).toBe(Number(content('meta[property="og:image:height"]')));
    expect(content('meta[property="og:image:alt"]')).not.toBe('');
    expect(content('meta[name="twitter:image"]')).toBe(image.href);
    expect(content('meta[name="twitter:image:alt"]')).toBe(
      content('meta[property="og:image:alt"]'),
    );
  });

  it('publishes a static entry document for every public app route', () => {
    const expected = Object.keys(router.routesByPath)
      .filter((path) => path !== '/' && !path.includes('$'))
      .concat(GUIDE_PAGES.filter(({ slug }) => slug).map(({ slug }) => `/guide/${slug}`))
      .sort();
    expect([...staticRoutes].sort()).toEqual(expected);
  });
});

/**
 * The repository's own settings on GitHub, which `gh repo edit` applies (README → Repository
 * settings): what a search result or a link to the repository shows. They say what the landing page
 * says, and point at the app.
 */
describe('the repository', () => {
  const ROOT = resolve(process.cwd(), '../..');
  const settings = JSON.parse(readFileSync(resolve(ROOT, '.github/repository.json'), 'utf8')) as {
    description: string;
    homepage: string;
    topics: string[];
    socialPreview: string;
  };

  it('describes itself in one line, in the landing page’s words', () => {
    const headline = page.querySelector('.hero h1')!.textContent!.trim();
    const description = page.querySelector('meta[name="description"]')!.getAttribute('content')!;
    expect(settings.description.startsWith(`${headline}. `)).toBe(true);
    expect(description.startsWith(settings.description)).toBe(true);
    expect(settings.description).not.toMatch(/\n/);
    // GitHub's limit.
    expect(settings.description.length).toBeLessThanOrEqual(350);
  });

  it('has the app as its homepage, where the site workflow publishes it', () => {
    const site = readFileSync(resolve(ROOT, '.github/workflows/site.yml'), 'utf8');
    const app = /name: app\s+url: (\S+)/.exec(site)?.[1];
    expect(app).toBeDefined();
    expect(settings.homepage.replace(/\/$/, '')).toBe(app?.replace(/\/$/, ''));
  });

  it('is found by the topics of what it does and what it reads', () => {
    expect(settings.topics).toEqual(
      expect.arrayContaining([
        'keyboard-layout',
        'zmk',
        'layout-analyzer',
        'ergonomic-keyboard',
        'keymap-drawer',
        'typescript',
      ]),
    );
    // GitHub takes at most 20, each lowercase letters, digits and hyphens, up to 50 characters.
    expect(settings.topics.length).toBeLessThanOrEqual(20);
    for (const topic of settings.topics) expect(topic).toMatch(/^[a-z0-9][a-z0-9-]{0,49}$/);
  });

  it('shows the landing page’s own image when a link to it is shared', () => {
    // Served by the landing page's site, where the link previews take it from too.
    expect(settings.socialPreview).toMatch(/^docs\/site\/assets\/img\/[\w-]+\.png$/);
    const file = resolve(ROOT, settings.socialPreview);
    // The size GitHub asks for, and under its limit of 1 MB.
    expect(pngSize(file)).toEqual({ width: 1280, height: 640 });
    expect(statSync(file).size).toBeLessThan(1_000_000);
  });
});

describe('landing analytics preferences', () => {
  const key = 'layerbench:analytics:landing';
  const notice = `${key}:notice`;
  const script = readFileSync(resolve(SITE, 'assets/analytics-preference.js'), 'utf8');

  function start({
    path = '/layerbench/',
    deliver = false,
    value = null,
    revision = null,
    gpc = false,
    active = true,
    failRead = false,
    failWrite = false,
    beacon = false,
  }: {
    path?: string;
    deliver?: boolean;
    value?: string | null;
    revision?: string | null;
    gpc?: boolean;
    active?: boolean;
    failRead?: boolean;
    failWrite?: boolean;
    beacon?: boolean;
  } = {}) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    if (active) doc.documentElement.dataset.analyticsEnabled = 'true';
    if (deliver)
      doc.documentElement.dataset.analyticsOrigin =
        'https://layerbench-analytics-staging.rafaelromao.workers.dev';
    if (beacon) doc.documentElement.dataset.webAnalyticsToken = 'a'.repeat(32);
    const fetch = vi.fn(async () => undefined);
    const browser = new EventTarget();
    const getItem = vi.fn((name: string) => {
      if (failRead) throw new Error('unavailable');
      if (name === notice) return revision;
      expect(name).toBe(key);
      return value;
    });
    const setItem = vi.fn((name: string, next: string) => {
      if (failWrite) throw new Error('unavailable');
      if (name === notice) {
        revision = next;
        return;
      }
      expect(name).toBe(key);
      value = next;
    });
    const removeItem = (name: string) => {
      expect(name).toBe(notice);
      revision = null;
    };
    runInNewContext(script, {
      fetch,
      URL,
      performance: { getEntriesByType: () => [{ domContentLoadedEventEnd: 114 }] },
      document: doc,
      window: Object.assign(browser, {
        top: browser,
        self: browser,
        location: new URL(path, 'https://rafaelromao.github.io/'),
      }),
      navigator: { globalPrivacyControl: gpc },
      localStorage: { getItem, setItem, removeItem },
    });
    return {
      doc,
      fetch,
      browser,
      getItem,
      setItem,
      optional: doc.querySelector<HTMLInputElement>('#analytics-optional')!,
      bar: doc.querySelector<HTMLElement>('#analytics-consent')!,
      allow: doc.querySelector<HTMLButtonElement>('#analytics-allow')!,
      only: doc.querySelector<HTMLButtonElement>('#analytics-optional-off')!,
      dismiss: doc.querySelector<HTMLButtonElement>('#analytics-dismiss')!,
    };
  }

  it('scopes delivery to this project, suppresses optional timing on withdrawal and sends no URL', () => {
    for (const state of [
      start({ deliver: true, path: '/another/' }),
      start({ deliver: true, active: false }),
    ])
      expect(state.fetch).not.toHaveBeenCalled();
    const state = start({
      deliver: true,
      value: 'all',
      revision: '3',
      path: '/layerbench/?private#private',
    });
    state.optional.click();
    state.browser.dispatchEvent(new Event('load'));
    expect(state.fetch).toHaveBeenCalledTimes(1);
    expect(state.fetch).toHaveBeenCalledWith(
      'https://layerbench-analytics-staging.rafaelromao.workers.dev/api/analytics',
      expect.objectContaining({
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        body: JSON.stringify({ version: 1, events: [{ name: 'landing_opened', dimensions: {} }] }),
      }),
    );
  });

  it('counts the essential visit whatever the preference, even with GPC, and nothing optional', () => {
    for (const options of [
      { gpc: true },
      { gpc: true, value: 'all', revision: '3' },
      { value: 'none' },
      { value: 'essential' },
      { failRead: true },
    ]) {
      const state = start({ deliver: true, ...options });
      state.browser.dispatchEvent(new Event('load'));
      expect(state.fetch).toHaveBeenCalledTimes(1);
      expect(state.fetch.mock.calls[0]).toEqual([
        expect.any(String),
        expect.objectContaining({
          body: JSON.stringify({
            version: 1,
            events: [{ name: 'landing_opened', dimensions: {} }],
          }),
        }),
      ]);
    }
  });

  it("runs Cloudflare's beacon as part of using the page, with no switch to stop it", () => {
    const loaded = (state: ReturnType<typeof start>) =>
      [...state.doc.head.querySelectorAll('script[data-cf-beacon]')].map((s) =>
        s.getAttribute('src'),
      );
    for (const options of [{ active: false }, { path: '/another/' }])
      expect(loaded(start({ deliver: true, beacon: true, ...options }))).toEqual([]);
    expect(loaded(start({ deliver: true }))).toEqual([]);
    for (const options of [{}, { gpc: true }, { value: 'none' }, { failRead: true }])
      expect(loaded(start({ deliver: true, beacon: true, ...options }))).toEqual([
        'https://static.cloudflareinsights.com/beacon.min.js',
      ]);
    const state = start({ deliver: true, beacon: true, value: 'all', revision: '3' });
    const policies = state.doc.head.querySelectorAll('meta[http-equiv]').length;
    state.optional.click();
    state.optional.click();
    expect(loaded(state)).toHaveLength(1);
    // Nothing is added to the page's policy to stop the script.
    expect(state.doc.head.querySelectorAll('meta[http-equiv]')).toHaveLength(policies);
  });

  it('has equal buttons and keeps the bar hidden in the shipped page', () => {
    const state = start({ active: false });
    expect(state.bar.hidden).toBe(true);
    expect(state.doc.querySelector('#analytics-essential')).toBeNull();
    expect(state.optional.checked).toBe(false);
    expect(state.allow.className).toBe(state.only.className);
    expect(state.allow.hasAttribute('autofocus')).toBe(false);
    expect(state.only.hasAttribute('autofocus')).toBe(false);
  });

  it('asks only before the first choice and persists both choices', () => {
    const state = start();
    expect(state.bar.hidden).toBe(false);
    state.allow.click();
    expect(state.setItem).toHaveBeenCalledWith(key, 'all');
    expect(state.optional.checked).toBe(true);
    expect(state.bar.hidden).toBe(true);
    state.optional.click();
    expect(state.setItem).toHaveBeenLastCalledWith(key, 'essential');
    expect(state.optional.checked).toBe(false);
    expect(state.optional.disabled).toBe(false);
    const other = start();
    other.only.click();
    expect(other.setItem).toHaveBeenCalledWith(key, 'essential');
    expect(other.bar.hidden).toBe(true);
  });

  it.each(['all', 'essential', 'none'])(
    'restores a stored %s choice, an earlier "none" meaning optional off',
    (value) => {
      const state = start({ value, revision: value === 'all' ? '3' : null });
      expect(state.bar.hidden).toBe(true);
      expect(state.optional.checked).toBe(value === 'all');
    },
  );

  it('requires fresh optional consent after activation or a changed notice', () => {
    const inactive = start({ active: false });
    inactive.optional.click();
    expect(inactive.setItem).toHaveBeenCalledWith(key, 'all');
    expect(inactive.setItem).not.toHaveBeenCalledWith(notice, expect.anything());
    const active = start({ value: 'all' });
    expect(active.bar.hidden).toBe(false);
    expect(active.optional.checked).toBe(false);
    active.allow.click();
    expect(active.setItem).toHaveBeenCalledWith(notice, '3');
    expect(active.optional.checked).toBe(true);
    // Consent given under the previous notice, which still offered a switch for the essential
    // counts, is asked for again.
    const earlier = start({ value: 'all', revision: '2' });
    expect(earlier.bar.hidden).toBe(false);
    expect(earlier.optional.checked).toBe(false);
    const earlierRefusal = start({ value: 'off' });
    expect(earlierRefusal.bar.hidden).toBe(true);
    expect(earlierRefusal.optional.checked).toBe(false);
    expect(start({ value: 'on' }).bar.hidden).toBe(false);
  });

  it('keeps the optional tier off with GPC, malformed storage, read failure or failed write', () => {
    for (const state of [
      start({ gpc: true, value: 'all', revision: '3' }),
      start({ value: 'bad' }),
      start({ failRead: true }),
    ]) {
      expect(state.bar.hidden).toBe(true);
      expect(state.optional.checked).toBe(false);
    }
    expect(start({ gpc: true }).optional.disabled).toBe(true);
    expect(start({ value: 'bad' }).optional.disabled).toBe(false);
    const state = start({ value: 'all', revision: '3', failWrite: true });
    state.optional.click();
    expect(state.optional.checked).toBe(false);
  });

  it('dismisses on Escape only when focus is in the bar', () => {
    const state = start();
    state.browser.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(state.bar.hidden).toBe(false);
    Object.defineProperty(state.doc, 'activeElement', { value: state.only });
    state.browser.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(state.bar.hidden).toBe(true);
    expect(state.setItem).not.toHaveBeenCalled();
  });

  it('dismisses without a choice and reacts to cross-tab choices', () => {
    const state = start();
    state.dismiss.click();
    expect(state.bar.hidden).toBe(true);
    expect(state.setItem).not.toHaveBeenCalled();
    const other = start();
    other.getItem.mockImplementation((name) => (name === key ? 'all' : null));
    other.browser.dispatchEvent(new StorageEvent('storage', { key }));
    expect(other.optional.checked).toBe(false);
    other.getItem.mockImplementation((name) => (name === key ? 'all' : '3'));
    other.browser.dispatchEvent(new StorageEvent('storage', { key: notice }));
    expect(other.bar.hidden).toBe(true);
    expect(other.optional.checked).toBe(true);
  });
});

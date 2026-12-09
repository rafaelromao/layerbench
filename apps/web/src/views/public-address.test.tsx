import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dragKey } from '../test/analyze-editing.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { renderRoute } from '../test/render.js';

const published = {
  layouts: ['qwerty', 'colemak'],
  compares: ['qwerty/colemak', 'colemak/qwerty'],
};
vi.mock('../url/published-catalog.js', () => ({ publishedCatalog: async () => published }));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

const open = (path: string) => renderRoute(path, { storage: new MemoryStorage(), browser: true });
const address = () => `${window.location.pathname}${window.location.search}${window.location.hash}`;
const shareButton = () => screen.findByRole('button', { name: 'Share link' }, { timeout: 25_000 });

describe('the address bar of a public view', () => {
  it('stays the public path of a layout opened by it, on Analyze', async () => {
    const route = open('/layout/qwerty/');
    await shareButton();
    await waitFor(() => expect(address()).toBe('/layout/qwerty/'));
    expect(route.currentPath()).toBe('/analyze');
    expect(window.history.length).toBeLessThan(3);
  }, 60_000);

  it('shows the public path for a legacy long link to an unchanged layout', async () => {
    open('/analyze?layout=qwerty');
    await shareButton();
    await waitFor(() => expect(address()).toBe('/layout/qwerty/'));
  }, 60_000);

  it('shows the public path of two layouts in their order, on Compare', async () => {
    const route = open('/compare/colemak/qwerty/');
    await waitFor(() => expect(route.currentPath()).toBe('/compare'));
    await waitFor(() => expect(address()).toBe('/compare/colemak/qwerty/'));
  }, 60_000);

  it('opens a resolved short link on the reader’s own settings, with no share marker, and mints no code', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    const real = globalThis.fetch;
    const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) =>
      String(input).includes('/api/share/')
        ? new Response(JSON.stringify({ target: '/analyze?layout=qwerty&share=1' }), {
            headers: { 'Content-Type': 'application/json' },
          })
        : real(input, init),
    );
    const route = renderRoute('/?share=xPt0aO', { storage: new MemoryStorage() });
    await waitFor(() => expect(route.currentPath()).not.toBe('/'));
    await shareButton();
    expect(route.currentAddress()).not.toContain('share');
    expect(route.currentAddress()).not.toContain('corpus');
    expect(route.currentAddress()).not.toContain('rules');
    expect(fetched.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  }, 60_000);

  it('leaves the long address once the layout is edited, at once, and returns when undone', async () => {
    const route = open('/layout/qwerty/');
    await shareButton();
    await waitFor(() => expect(address()).toBe('/layout/qwerty/'));
    await dragKey('LTP', 'LTR');
    await screen.findByText('unsaved');
    // Before the draft is encoded: the link still names qwerty, but the address must not.
    expect(address()).not.toMatch(/^\/layout\//);
    expect(route.currentPath()).toBe('/analyze');
    await waitFor(() => expect(address()).toContain('inline'), { timeout: 10_000 });
  }, 90_000);

  it('does not give the Library a public path', async () => {
    open('/library');
    await screen.findByRole('heading', { name: /Library/i }, { timeout: 25_000 });
    expect(address()).toBe('/library');
  }, 60_000);
});

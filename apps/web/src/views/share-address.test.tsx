import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

const shareButton = () => screen.findByRole('button', { name: 'Share link' }, { timeout: 25_000 });

describe('opening a short Share link', () => {
  it.each(['', 'corpus=en-general&'])(
    'opens a resolved short link (%s) on the reader’s own settings, with no share marker, and mints no code',
    async (settings) => {
      vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
      const real = globalThis.fetch;
      const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) =>
        String(input).includes('/api/share/')
          ? new Response(JSON.stringify({ target: `/analyze?${settings}layout=qwerty&share=1` }), {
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
    },
    60_000,
  );
});

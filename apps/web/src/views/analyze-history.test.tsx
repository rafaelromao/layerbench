import { bundledLayout, type Layout, toCanonicalJson } from '@layerbench/core';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { showLayer, shownLayer } from '../test/layers.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { RecordingClient } from '../test/recording-client.js';
import { renderRoute } from '../test/render.js';
import { encodeInline } from '../url/inline.js';
import { buildPortableTarget } from '../url/share-target.js';

afterEach(cleanup);

/**
 * Back and Forward across the three ways a layout is referred to in the address: a public name, a
 * snapshot carried in the link (inline), and a saved layout's own id (compact). The three name the
 * same layout with its layers in different orders, so a layer index read against the wrong
 * snapshot shows another layer, and every entry is compared with the same address opened afresh.
 */
const original = bundledLayout('magic-romak')!;
const byName = (names: string[]): Layout => ({
  ...original,
  layers: names.map((name) => original.layers.find((layer) => layer.name === name)!),
});
const ORDER = {
  public: original.layers.map((layer) => layer.name),
  inline: ['Alpha 1', 'Alpha 2', 'Symbols', 'Ç extension', 'Numbers'],
  compact: ['Alpha 1', 'Numbers', 'Alpha 2', 'Ç extension', 'Symbols'],
};
type Kind = keyof typeof ORDER;
const KINDS = Object.keys(ORDER) as Kind[];

async function seeded(): Promise<MemoryStorage> {
  const storage = new MemoryStorage();
  await storage.put(
    'layouts',
    'mine',
    toCanonicalJson({ ...byName(ORDER.compact), id: 'mine', name: 'Mine' }),
  );
  return storage;
}

async function entry(kind: Kind, layer: number): Promise<{ href: string; shows: string }> {
  const layout =
    kind === 'public'
      ? 'magic-romak'
      : kind === 'compact'
        ? 'custom:mine'
        : `inline:${await encodeInline(byName(ORDER.inline))}`;
  const search = {
    layout,
    corpus: 'en-general',
    sample: '10000',
    ...(layer > 0 && { layer: String(layer) }),
  };
  // A saved layout's id is no portable link, so its address is written as the app writes it.
  const href =
    kind === 'compact'
      ? `/analyze?${new URLSearchParams(search)}`
      : await buildPortableTarget({
          baseHref: '/analyze',
          origin: window.location.origin,
          route: 'analyze',
          search,
        });
  return { href, shows: ORDER[kind][layer]! };
}

async function reopened(href: string): Promise<string> {
  const fresh = renderRoute(href, { client: new RecordingClient(), storage: await seeded() });
  try {
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    return shownLayer();
  } finally {
    fresh.unmount();
  }
}

describe('Analyze history across layout snapshot transitions', () => {
  const pairs = KINDS.flatMap((from) =>
    KINDS.filter((to) => to !== from).map((to) => ({ from, to })),
  );

  it.each(pairs)(
    'restores each entry from $from to $to, Back then Forward',
    async ({ from, to }) => {
      const first = await entry(from, 3);
      const second = await entry(to, 1);
      const source = renderRoute(second.href, {
        client: new RecordingClient(),
        storage: await seeded(),
        historyEntries: [first.href, second.href],
      });
      await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
      expect(shownLayer()).toBe(second.shows);

      source.back();
      await waitFor(() => expect(shownLayer()).toBe(first.shows));
      const backAddress = source.currentAddress();
      source.forward();
      await waitFor(() => expect(shownLayer()).toBe(second.shows));
      const forwardAddress = source.currentAddress();
      source.unmount();

      expect(await reopened(backAddress)).toBe(first.shows);
      expect(await reopened(forwardAddress)).toBe(second.shows);
    },
    60_000,
  );

  it('keeps Undo across a layer change within the same reference', async () => {
    const { href } = await entry('inline', 0);
    const source = renderRoute(href, {
      client: new RecordingClient(),
      storage: await seeded(),
      historyEntries: [href],
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    const user = userEvent.setup();
    fireEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Numbers left' }));
    const undo = await screen.findByRole('button', { name: /^Undo/ });
    await waitFor(() => expect(undo).not.toHaveAttribute('aria-disabled', 'true'));
    fireEvent.click(screen.getByRole('tab', { name: 'Board' }));
    await showLayer(user, 'Symbols');
    await showLayer(user, 'Alpha 2');
    expect(screen.getByRole('button', { name: /^Undo/ })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
    source.unmount();
  }, 60_000);
});

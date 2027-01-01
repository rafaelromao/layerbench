import { bundledLayout, type Layout, toCanonicalJson } from '@layerbench/core';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { keepLocalDraft } from '../layout-session/local-draft.js';
import { useToasts } from '../state/toasts.js';
import { dragKey } from '../test/analyze-editing.js';
import { holdNextCompression } from '../test/held-compression.js';
import { showLayer, shownLayer } from '../test/layers.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { RecordingClient } from '../test/recording-client.js';
import { openSettings, renderRoute } from '../test/render.js';
import { addressTooLong } from '../url/address-budget.js';
import { toFragment } from '../url/fragment.js';
import {
  decodeInline,
  encodeInline,
  encodeInlineSnapshot,
  MAX_INLINE_BYTES,
} from '../url/inline.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Printable text a compressor cannot shrink much: its address grows with its length. */
function noise(length: number): string {
  let seed = 17;
  const chars = new Array<string>(length);
  for (let i = 0; i < length; i++) {
    seed = (seed * 48_271) % 2_147_483_647;
    chars[i] = String.fromCharCode(32 + (seed % 95));
  }
  return chars.join('');
}

function holdNextDecompression() {
  const NativeDecompressionStream = globalThis.DecompressionStream;
  let signalStarted = () => {};
  let release = () => {};
  let signalFinished = () => {};
  const started = new Promise<void>((resolve) => {
    signalStarted = resolve;
  });
  const mayFinish = new Promise<void>((resolve) => {
    release = resolve;
  });
  const finished = new Promise<void>((resolve) => {
    signalFinished = resolve;
  });
  let held = false;

  class HeldDecompressionStream {
    readonly readable: ReadableStream<Uint8Array>;
    readonly writable: WritableStream<BufferSource>;

    constructor(format: CompressionFormat) {
      const stream = new NativeDecompressionStream(format);
      const writer = stream.writable.getWriter();
      this.readable = stream.readable;
      this.writable = new WritableStream({
        async write(chunk) {
          if (!held) {
            held = true;
            signalStarted();
            await mayFinish;
          }
          await writer.write(chunk);
        },
        async close() {
          await writer.close();
          signalFinished();
        },
        abort(reason) {
          return writer.abort(reason);
        },
      });
    }
  }

  vi.stubGlobal(
    'DecompressionStream',
    HeldDecompressionStream as unknown as typeof DecompressionStream,
  );
  return { started, release, finished };
}

async function pressShare(user: ReturnType<typeof userEvent.setup>, held = false) {
  await user.click(screen.getByRole('button', { name: 'Share' }));
  if (!held)
    await user.click(await screen.findByRole('button', { name: 'Copy link' }, { timeout: 25000 }));
}

/**
 * The address the app writes for a view, absolute: its layouts never saved ride after the `#`, as
 * they do in the address bar.
 */
async function viewHref(input: {
  route: 'analyze' | 'compare';
  search: Record<string, string | undefined>;
  baseHref?: string;
  origin?: string;
}): Promise<string> {
  const url = new URL(`/${input.route}`, window.location.origin);
  for (const [key, value] of Object.entries(input.search))
    if (value !== undefined) url.searchParams.set(key, value);
  return toFragment(url).href;
}

describe('Analyze and Compare share links', () => {
  it('copies the layout alone, and a reader opens it on their own analysis settings', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const source = renderRoute(
      '/analyze?layout=qwerty&corpus=en-general&corpus2=pt-br-general&mix=65&rules=cyanophage&case=model&text=sym&space=1&heat=effort&sample=10000&off=adaptive,combos&layer=0',
      { client: new RecordingClient(), storage: new MemoryStorage() },
    );

    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await pressShare(user);
    // An unchanged public layout on its first layer needs no dialog: its public page is the link,
    // whatever the analysis it is looked at on. Where no page is published, the dialog offers the
    // regular link, which is the same layout and no more.
    if (writeText.mock.calls.length === 0) {
      await waitFor(() => expect(screen.getByLabelText('Regular link')).toBeInTheDocument());
      const link = new URL((screen.getByLabelText('Regular link') as HTMLInputElement).value);
      expect([...link.searchParams.keys()].sort()).toEqual(['layout', 'share']);
      expect(link.searchParams.get('layout')).toBe('qwerty');
      expect(link.hash).toBe('');
    }
    source.unmount();

    const reader = new RecordingClient();
    renderRoute('/analyze?layout=qwerty&share=1', { client: reader, storage: new MemoryStorage() });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await waitFor(() => expect(reader.analyses.length).toBeGreaterThan(0));
    expect(reader.analyses[0]?.layout.name).toBe('Qwerty');
    expect(reader.analyses[0]?.settings).toMatchObject({
      corpus: 'en-general',
      corpus2: null,
      rules: expect.objectContaining({ id: 'layouts_doc' }),
      caseMode: 'fold',
      textClass: 'letters',
      universe: 'no_space',
    });
  }, 60_000);

  it('follows same-layout layer history and shares the layer currently shown', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const target = await viewHref({
      baseHref: '/analyze',
      origin: window.location.origin,
      route: 'analyze',
      search: {
        layout: 'magic-romak',
        corpus: 'pt-br-general',
        sample: '10000',
        layer: '1',
      },
    });
    const source = renderRoute(target.replace(window.location.origin, ''), {
      client: new RecordingClient(),
      storage: new MemoryStorage(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await waitFor(() => expect(shownLayer()).toBe('Alpha 2'));

    await dragKey('LTR', 'LTM');
    await screen.findByText('unsaved');
    await waitFor(() =>
      expect(new URLSearchParams(source.currentSearch()).get('layout')).toMatch(/^inline:/),
    );

    const layerTarget = async (layer: number | null) => {
      const search = Object.fromEntries(new URLSearchParams(source.currentSearch()));
      if (layer === null) delete search.layer;
      else search.layer = String(layer);
      return (
        await viewHref({
          baseHref: '/analyze',
          origin: window.location.origin,
          route: 'analyze',
          search,
        })
      ).replace(window.location.origin, '');
    };
    const alpha1 = await layerTarget(null);
    const alpha2 = await layerTarget(1);
    source.push(alpha1);
    await waitFor(() => expect(shownLayer()).toBe('Alpha 1'));
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled();

    source.push(alpha2);
    await waitFor(() => expect(shownLayer()).toBe('Alpha 2'));
    source.back();
    await waitFor(() => expect(shownLayer()).toBe('Alpha 1'));
    await pressShare(user);
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    let shared = new URL(writeText.mock.calls[0]?.[0] ?? '');
    expect(new URLSearchParams(shared.hash.slice(1)).get('layout')).toMatch(/^inline:/);
    expect(shared.searchParams.has('layer')).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Close' }));
    source.forward();
    await waitFor(() => expect(shownLayer()).toBe('Alpha 2'));
    await pressShare(user);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    shared = new URL(writeText.mock.calls[1]?.[0] ?? '');
    expect(new URLSearchParams(shared.hash.slice(1)).get('layout')).toMatch(/^inline:/);
    expect(shared.searchParams.get('layer')).toBe('1');

    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Redo' })).toBeEnabled();
  }, 60_000);

  it('clamps an unavailable history layer while the Combos panel is open', async () => {
    const user = userEvent.setup();
    const source = renderRoute('/analyze?layout=magic-romak&corpus=en-general&sample=10000', {
      storage: new MemoryStorage(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await user.click(screen.getByRole('tab', { name: 'Combos' }));
    expect(screen.getByRole('region', { name: 'Combos' })).toBeInTheDocument();
    const lastLayer = bundledLayout('magic-romak')?.layers.at(-1)?.name;
    expect(lastLayer).toBeDefined();

    source.push('/analyze?layout=magic-romak&corpus=en-general&sample=10000&layer=31');

    await waitFor(() => expect(shownLayer()).toBe(lastLayer));
    expect(screen.getByRole('region', { name: 'Combos' })).toBeInTheDocument();
    expect(new URLSearchParams(source.currentSearch()).get('layer')).toBe(
      String((bundledLayout('magic-romak')?.layers.length ?? 1) - 1),
    );
  }, 60_000);

  it('normalizes an invalid history layer when the last layer is already selected', async () => {
    const user = userEvent.setup();
    const layerCount = bundledLayout('magic-romak')?.layers.length ?? 1;
    const lastLayer = layerCount - 1;
    const source = renderRoute(
      `/analyze?layout=magic-romak&corpus=en-general&sample=10000&layer=${lastLayer}`,
      { storage: new MemoryStorage() },
    );
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await user.click(screen.getByRole('tab', { name: 'Combos' }));
    expect(shownLayer()).toBe(bundledLayout('magic-romak')?.layers.at(-1)?.name);

    source.push('/analyze?layout=magic-romak&corpus=en-general&sample=10000&layer=31');

    await waitFor(() =>
      expect(new URLSearchParams(source.currentSearch()).get('layer')).toBe(String(lastLayer)),
    );
    expect(screen.getByRole('region', { name: 'Combos' })).toBeInTheDocument();
  }, 60_000);

  it('cancels Share when the editor layer changes while the catalog loads', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderRoute('/analyze?layout=magic-romak&corpus=en-general&sample=10000', {
      storage: new MemoryStorage(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    let release = () => {};
    let signal = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      signal = resolve;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        signal();
        await held;
        return new Response('', { status: 503 });
      }),
    );
    try {
      await pressShare(user, true);
      await started;
      await user.click(screen.getByRole('button', { name: 'Next layer' }));
      await user.click(screen.getByRole('button', { name: 'Previous layer' }));
    } finally {
      release();
    }
    await waitFor(() => expect(screen.getByRole('button', { name: 'Share' })).toBeEnabled());
    expect(writeText).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/view changed while the image was prepared/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
  }, 60_000);

  it('cancels Share when the editor layer changes during compression', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const target = await viewHref({
      baseHref: '/analyze',
      origin: window.location.origin,
      route: 'analyze',
      search: {
        layout: 'magic-romak',
        corpus: 'pt-br-general',
        sample: '10000',
        layer: '1',
      },
    });
    renderRoute(target.replace(window.location.origin, ''), {
      client: new RecordingClient(),
      storage: new MemoryStorage(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await waitFor(() => expect(shownLayer()).toBe('Alpha 2'));
    const compression = holdNextCompression();

    await dragKey('LTR', 'LTM');
    await screen.findByText('unsaved');
    await compression.started;
    try {
      await pressShare(user, true);
      await user.click(screen.getByRole('button', { name: 'Next layer' }));
      await waitFor(() => expect(shownLayer()).not.toBe('Alpha 2'));
    } finally {
      compression.release();
    }
    await compression.finished;
    await waitFor(() => expect(screen.getByRole('button', { name: 'Share' })).toBeEnabled());
    expect(writeText).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/view changed while the image was prepared/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
  }, 60_000);

  it('does not share an old opening after Back during draft compression', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const previous = '/analyze?layout=qwerty&corpus=en-general&sample=10000';
    const current = '/analyze?layout=magic-romak&corpus=pt-br-general&sample=10000&layer=1';
    const source = renderRoute(current, {
      historyEntries: [previous, current],
      storage: new MemoryStorage(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await waitFor(() => expect(shownLayer()).toBe('Alpha 2'));
    const compression = holdNextCompression();

    await dragKey('LTR', 'LTM');
    await screen.findByText('unsaved');
    await compression.started;
    try {
      await pressShare(user, true);
      source.back();
      await waitFor(() => {
        expect(new URLSearchParams(source.currentSearch()).get('layout')).toBe('qwerty');
        expect(new URLSearchParams(source.currentSearch()).get('corpus')).toBe('en-general');
      });
    } finally {
      compression.release();
    }
    await compression.finished;
    await waitFor(() => expect(screen.getByRole('button', { name: 'Share' })).toBeEnabled());

    expect(source.currentPath()).toBe('/analyze');
    expect(new URLSearchParams(source.currentSearch()).get('layout')).toBe('qwerty');
    expect(writeText).not.toHaveBeenCalled();
  }, 60_000);

  it('cancels Share when Back happens while its inline target is being validated', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const previous = '/analyze?layout=qwerty&corpus=en-general&sample=10000';
    const current = '/analyze?layout=magic-romak&corpus=pt-br-general&sample=10000&layer=1';
    const source = renderRoute(current, {
      historyEntries: [previous, current],
      storage: new MemoryStorage(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await waitFor(() => expect(shownLayer()).toBe('Alpha 2'));
    const compression = holdNextCompression();
    const decompression = holdNextDecompression();

    await dragKey('LTR', 'LTM');
    await screen.findByText('unsaved');
    await compression.started;
    try {
      await pressShare(user, true);
      compression.release();
      await compression.finished;
      await decompression.started;
      source.back();
      await waitFor(() => {
        expect(new URLSearchParams(source.currentSearch()).get('layout')).toBe('qwerty');
        expect(new URLSearchParams(source.currentSearch()).get('corpus')).toBe('en-general');
      });
    } finally {
      compression.release();
      decompression.release();
    }
    await decompression.finished;
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(source.currentPath()).toBe('/analyze');
    expect(new URLSearchParams(source.currentSearch()).get('layout')).toBe('qwerty');
    expect(writeText).not.toHaveBeenCalled();
  }, 60_000);

  it('cancels Share on same-layout Back during target validation', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const previous = '/analyze?layout=magic-romak&corpus=en-general&sample=10000';
    const current = '/analyze?layout=magic-romak&corpus=pt-br-general&sample=10000&layer=1';
    const source = renderRoute(current, {
      historyEntries: [previous, current],
      storage: new MemoryStorage(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await waitFor(() => expect(shownLayer()).toBe('Alpha 2'));
    const compression = holdNextCompression();
    const decompression = holdNextDecompression();

    await dragKey('LTR', 'LTM');
    await screen.findByText('unsaved');
    await compression.started;
    try {
      await pressShare(user, true);
      compression.release();
      await compression.finished;
      await decompression.started;
      source.back();
      await waitFor(() => {
        const search = new URLSearchParams(source.currentSearch());
        expect(search.get('corpus')).toBe('en-general');
        expect(search.has('layer')).toBe(false);
      });
    } finally {
      compression.release();
      decompression.release();
    }
    await decompression.finished;
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(source.currentPath()).toBe('/analyze');
    expect(new URLSearchParams(source.currentSearch()).get('corpus')).toBe('en-general');
    expect(writeText).not.toHaveBeenCalled();
  }, 60_000);

  it('does not share an Analyze layer superseded during target validation', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderRoute('/analyze?layout=magic-romak&corpus=en-general&sample=10000', {
      storage: new MemoryStorage(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await dragKey('LTR', 'LTM');
    await screen.findByText('unsaved');
    const decompression = holdNextDecompression();
    await pressShare(user, true);
    await decompression.started;
    try {
      await user.click(screen.getByRole('button', { name: 'Next layer' }));
    } finally {
      decompression.release();
    }
    await decompression.finished;
    await waitFor(() => expect(screen.getByRole('button', { name: 'Share' })).toBeEnabled());
    expect(writeText).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/view changed while the image was prepared/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
  }, 60_000);

  it('does not compare an old opening after Back during draft compression', async () => {
    const user = userEvent.setup();
    const previous = '/analyze?layout=qwerty&corpus=en-general&sample=10000';
    const current = '/analyze?layout=magic-romak&corpus=pt-br-general&sample=10000&layer=1';
    const source = renderRoute(current, {
      historyEntries: [previous, current],
      storage: new MemoryStorage(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await waitFor(() => expect(shownLayer()).toBe('Alpha 2'));
    const compression = holdNextCompression();

    await dragKey('LTR', 'LTM');
    await screen.findByText('unsaved');
    await compression.started;
    try {
      await user.click(screen.getByRole('button', { name: 'Compare' }));
      source.back();
      await waitFor(() => {
        expect(new URLSearchParams(source.currentSearch()).get('layout')).toBe('qwerty');
        expect(new URLSearchParams(source.currentSearch()).get('corpus')).toBe('en-general');
      });
    } finally {
      compression.release();
    }
    await compression.finished;
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(source.currentPath()).toBe('/analyze');
    expect(new URLSearchParams(source.currentSearch()).get('layout')).toBe('qwerty');
    expect(screen.getByRole('region', { name: 'Layout' })).toBeInTheDocument();
  }, 60_000);

  it('cancels Compare on same-layout Back during draft compression', async () => {
    const user = userEvent.setup();
    const previous = '/analyze?layout=magic-romak&corpus=en-general&sample=10000';
    const current = '/analyze?layout=magic-romak&corpus=pt-br-general&sample=10000&layer=1';
    const source = renderRoute(current, {
      historyEntries: [previous, current],
      storage: new MemoryStorage(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await waitFor(() => expect(shownLayer()).toBe('Alpha 2'));
    const compression = holdNextCompression();

    await dragKey('LTR', 'LTM');
    await screen.findByText('unsaved');
    await compression.started;
    try {
      await user.click(screen.getByRole('button', { name: 'Compare' }));
      source.back();
      await waitFor(() => {
        const search = new URLSearchParams(source.currentSearch());
        expect(search.get('corpus')).toBe('en-general');
        expect(search.has('layer')).toBe(false);
      });
    } finally {
      compression.release();
    }
    await compression.finished;
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(source.currentPath()).toBe('/analyze');
    expect(new URLSearchParams(source.currentSearch()).get('corpus')).toBe('en-general');
  }, 60_000);

  it('cancels Share on same-layout Back during draft compression', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const previous = '/analyze?layout=magic-romak&corpus=en-general&sample=10000';
    const current = '/analyze?layout=magic-romak&corpus=pt-br-general&sample=10000&layer=1';
    const source = renderRoute(current, {
      historyEntries: [previous, current],
      storage: new MemoryStorage(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await waitFor(() => expect(shownLayer()).toBe('Alpha 2'));
    const compression = holdNextCompression();

    await dragKey('LTR', 'LTM');
    await screen.findByText('unsaved');
    await compression.started;
    try {
      await pressShare(user, true);
      source.back();
      await waitFor(() => {
        const search = new URLSearchParams(source.currentSearch());
        expect(search.get('corpus')).toBe('en-general');
        expect(search.has('layer')).toBe(false);
      });
    } finally {
      compression.release();
    }
    await compression.finished;
    await waitFor(() => expect(screen.getByRole('button', { name: 'Share' })).toBeEnabled());

    expect(source.currentPath()).toBe('/analyze');
    expect(new URLSearchParams(source.currentSearch()).get('corpus')).toBe('en-general');
    expect(writeText).not.toHaveBeenCalled();
  }, 60_000);

  it.each(['Share', 'Compare'])(
    'cancels %s after analysis settings change',
    async (action) => {
      const user = userEvent.setup();
      const writeText = vi.fn(async (_text: string) => {});
      vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
      const source = renderRoute(
        '/analyze?layout=magic-romak&corpus=pt-br-general&sample=10000&layer=1',
        { storage: new MemoryStorage() },
      );
      await waitFor(() => expect(shownLayer()).toBe('Alpha 2'), { timeout: 25_000 });
      const compression = holdNextCompression();
      await dragKey('LTR', 'LTM');
      await compression.started;
      try {
        await user.click(screen.getByRole('button', { name: action }));
        const settings = await openSettings();
        await user.selectOptions(
          within(settings).getByRole('combobox', { name: 'Corpus' }),
          'en-general',
        );
        await user.click(within(settings).getByRole('button', { name: 'Done' }));
        await user.click(screen.getByRole('button', { name: 'Next layer' }));
      } finally {
        compression.release();
      }
      await compression.finished;
      await waitFor(() => expect(screen.getByRole('button', { name: 'Share' })).toBeEnabled());
      expect(source.currentPath()).toBe('/analyze');
      expect(new URLSearchParams(source.currentSearch()).get('corpus')).toBe('en-general');
      expect(writeText).not.toHaveBeenCalled();
    },
    60_000,
  );

  it('captures an edit made immediately before the share action', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const sourceClient = new RecordingClient();
    const source = renderRoute('/analyze?layout=qwerty&corpus=en-general&sample=10000', {
      client: sourceClient,
      storage: new MemoryStorage(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });

    await dragKey('LTP', 'LTR');
    await screen.findByText('unsaved');
    await pressShare(user);
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    const edited = sourceClient.analyses.at(-1)?.layout;
    expect(edited).toBeDefined();

    const target = new URL(writeText.mock.calls[0]?.[0] ?? '');
    const inline = new URLSearchParams(target.hash.slice(1)).get('layout');
    const { id: _id, ...shareableLayout } = edited ?? {};
    source.unmount();
    const reloadClient = new RecordingClient();
    renderRoute(`${target.pathname}${target.search}${target.hash}`, {
      client: reloadClient,
      storage: new MemoryStorage(),
    });
    await waitFor(() => expect(reloadClient.analyses.length).toBeGreaterThan(0));
    const decoded = await decodeInline((inline ?? '').slice('inline:'.length));
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(toCanonicalJson(decoded.layout)).toEqual(
        toCanonicalJson(shareableLayout as unknown as Layout),
      );
      expect(reloadClient.analyses[0]?.layout).toEqual(toCanonicalJson(decoded.layout));
    }
  }, 60_000);

  it('does not share a draft whose edit was undone while compression was pending', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const source = renderRoute('/analyze?layout=qwerty&corpus=en-general&sample=10000', {
      storage: new MemoryStorage(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    const compression = holdNextCompression();

    await dragKey('LTP', 'LTR');
    await screen.findByText('unsaved');
    await compression.started;
    try {
      await user.click(screen.getByRole('button', { name: 'Undo' }));
      await waitFor(() =>
        expect(new URLSearchParams(source.currentSearch()).get('layout')).toBe('qwerty'),
      );
    } finally {
      compression.release();
    }
    await compression.finished;
    expect(new URLSearchParams(source.currentSearch()).get('layout')).toBe('qwerty');

    await pressShare(user);
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    const target = new URL(writeText.mock.calls[0]?.[0] ?? '');
    const layoutRef =
      target.searchParams.get('layout') ?? new URLSearchParams(target.hash.slice(1)).get('layout');
    expect(layoutRef).toBe('qwerty');
  }, 60_000);

  it('keeps an async generated link selectable when clipboard writing fails', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async (_text: string) => {
      throw new Error('clipboard access denied');
    });
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const source = renderRoute('/analyze?layout=qwerty&corpus=en-general&sample=10000', {
      storage: new MemoryStorage(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });

    await dragKey('LTP', 'LTR');
    await screen.findByText('unsaved');
    await pressShare(user);

    const link = (await screen.findByLabelText('Regular link')) as HTMLInputElement;
    await waitFor(() => expect(link.value).toContain('#layout=inline%3A'));
    expect(writeText).toHaveBeenCalledOnce();
    expect(link).toHaveFocus();
    expect(link.selectionStart).toBe(0);
    expect(link.selectionEnd).toBe(link.value.length);

    source.unmount();
  }, 60_000);

  it('does not offer a Library card link beyond the Pages request budget', async () => {
    const id = 'r'.repeat(7_830);
    const query = new URLSearchParams({
      corpus: 'en-general',
      sample: '10000',
      rules: `custom:${id}`,
    });
    renderRoute(`/library?${query}`, {
      client: new RecordingClient(),
      storage: new MemoryStorage(),
    });
    const name = 'Analyze Hands Down Promethium';
    const title = await screen.findByRole('heading', { name: 'Hands Down Promethium', level: 3 });
    const card = within(title.closest('article')!);
    expect(card.queryByRole('link', { name })).not.toBeInTheDocument();
    fireEvent.click(card.getByRole('button', { name }));
    expect(useToasts.getState().toasts.map(({ text }) => text)).toEqual(
      expect.arrayContaining([expect.stringMatching(/URL would be too long.*smaller layout/i)]),
    );
  }, 60_000);

  it('swaps with the key shown during playback, not the same position on the base', async () => {
    const user = userEvent.setup();
    const source = renderRoute('/analyze?layout=magic-romak&corpus=pt-br-general&sample=10000', {
      client: new RecordingClient(),
    });
    const original = bundledLayout('magic-romak')!;
    await user.click(await screen.findByRole('button', { name: /^Key LHM:/ }));
    await user.click(await screen.findByRole('button', { name: 'Swap with…' }));
    fireEvent.change(screen.getByLabelText('How is this typed?'), { target: { value: 'ação' } });
    const presses = await screen.findByRole('list', { name: 'Presses' });
    await user.click(within(presses).getByRole('button', { name: /LBM/ }));
    await user.click(screen.getByRole('button', { name: /^Key LBM:/ }));
    const draft = async () => {
      const ref = new URLSearchParams(source.currentSearch()).get('layout')!;
      expect(ref).toMatch(/^inline:/);
      return decodeInline(ref.slice('inline:'.length));
    };
    await waitFor(async () => {
      expect(await draft()).toMatchObject({
        ok: true,
        layout: {
          layers: [
            { bindings: { LBM: original.layers[0].bindings.LBM } },
            { bindings: { LBM: original.layers[0].bindings.LHM } },
            ...original.layers.slice(2),
          ],
        },
      });
    });
  });

  it('keeps an oversized added layer and its selection together in a local draft', async () => {
    useToasts.setState({ toasts: [] });
    const base = bundledLayout('magic-romak')!;
    const original = {
      ...base,
      description: 'x'.repeat(
        MAX_INLINE_BYTES -
          new TextEncoder().encode(JSON.stringify(toCanonicalJson({ ...base, description: 'x' })))
            .length -
          12,
      ),
    };
    const layout = `inline:${await encodeInline(original)}`;
    const href = await viewHref({
      baseHref: '/analyze',
      origin: window.location.origin,
      route: 'analyze',
      search: { layout, corpus: 'en-general', sample: '10000' },
    });
    const source = renderRoute(href, { client: new RecordingClient() });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    fireEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    fireEvent.change(screen.getByLabelText('New layer name'), { target: { value: 'Nav' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add layer' }));
    await waitFor(() =>
      expect(new URLSearchParams(source.currentSearch()).get('layout')).toMatch(/^local-draft:/),
    );
    const search = new URLSearchParams(source.currentSearch());
    expect(search.get('layer')).toBe(String(original.layers.length));
    fireEvent.click(screen.getByRole('tab', { name: 'Board' }));
    expect(shownLayer()).toBe('Nav');
    await showLayer(userEvent.setup(), 'Nav');
    expect(shownLayer()).toBe('Nav');
    expect(new URLSearchParams(source.currentSearch()).get('layer')).toBe(
      String(original.layers.length),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled());
    expect(new URLSearchParams(source.currentSearch()).has('layer')).toBe(false);
  }, 60_000);

  it('keeps the selected layer with an unrelated oversized local edit', async () => {
    useToasts.setState({ toasts: [] });
    const base = bundledLayout('colemak')!;
    const addedLayerIndex = base.layers.length;
    const storage = new MemoryStorage();
    await storage.put(
      'layouts',
      'mine',
      toCanonicalJson({ ...base, id: 'mine', name: 'My Layout' }),
    );
    const source = renderRoute('/analyze?layout=qwerty&corpus=en-general&sample=10000', {
      client: new RecordingClient(),
      storage,
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await userEvent.selectOptions(
      await screen.findByRole('combobox', { name: 'Layout' }),
      'custom:mine',
    );
    // Fits inline, so it travels whole rather than by its compact reference; `custom:mine` is
    // still the fallback `write` keeps for when a later edit does not fit.
    await waitFor(() =>
      expect(new URLSearchParams(source.currentSearch()).get('layout')).toMatch(/^inline:/),
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    fireEvent.change(screen.getByLabelText('New layer name'), { target: { value: 'Nav' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add layer' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Board' }));
    await waitFor(() => {
      const search = new URLSearchParams(source.currentSearch());
      expect(search.get('layout')).toMatch(/^inline:/);
      expect(search.get('layer')).toBe(String(addedLayerIndex));
    });
    expect(shownLayer()).toBe('Nav');
    const settings = await openSettings();
    const description = within(settings).getByRole('textbox', { name: 'Description' });
    fireEvent.change(description, { target: { value: 'x'.repeat(3_000_000) } });
    fireEvent.blur(description);
    fireEvent.click(within(settings).getByRole('button', { name: 'Done' }));
    await waitFor(() =>
      expect(new URLSearchParams(source.currentSearch()).get('layout')).toMatch(/^local-draft:/),
    );
    const search = new URLSearchParams(source.currentSearch());
    expect(search.get('layer')).toBe(String(addedLayerIndex));
    expect(shownLayer()).toBe('Nav');
    const layers = within(screen.getByRole('group', { name: 'Layers' }));
    fireEvent.click(layers.getByRole('button', { name: 'Previous layer' }));
    expect(shownLayer()).toBe(base.layers.at(-1)?.name ?? base.layers.at(-1)?.id);
    fireEvent.click(layers.getByRole('button', { name: 'Next layer' }));
    expect(shownLayer()).toBe('Nav');
    expect(new URLSearchParams(source.currentSearch()).get('layer')).toBe(String(addedLayerIndex));
  }, 60_000);

  it('keeps the selected layer identity paired with an oversized local reorder', async () => {
    useToasts.setState({ toasts: [] });
    const base = bundledLayout('colemak')!;
    const baseName = base.layers[0].name ?? base.layers[0].id;
    const storage = new MemoryStorage();
    await storage.put(
      'layouts',
      'mine',
      toCanonicalJson({ ...base, id: 'mine', name: 'My Layout' }),
    );
    const source = renderRoute('/analyze?layout=qwerty&corpus=en-general&sample=10000', {
      client: new RecordingClient(),
      storage,
    });
    const user = userEvent.setup();
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Layout' }),
      'custom:mine',
    );
    await waitFor(() =>
      expect(new URLSearchParams(source.currentSearch()).get('layout')).toMatch(/^inline:/),
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    for (const name of ['Nav', 'Second']) {
      fireEvent.change(screen.getByLabelText('New layer name'), { target: { value: name } });
      fireEvent.click(screen.getByRole('button', { name: 'Add layer' }));
      await waitFor(() =>
        expect(
          decodeInline(
            new URLSearchParams(source.currentSearch()).get('layout')!.slice('inline:'.length),
          ),
        ).resolves.toMatchObject({
          ok: true,
          layout: { layers: expect.arrayContaining([expect.objectContaining({ name })]) },
        }),
      );
    }
    fireEvent.click(screen.getByRole('tab', { name: 'Board' }));
    await showLayer(user, baseName);
    // The description alone is oversized, so every further write falls back to the saved
    // reference; viewing the base layer throughout keeps that fallback's layer accurate, since
    // the base layer never moves.
    const settings = await openSettings();
    const description = within(settings).getByRole('textbox', { name: 'Description' });
    fireEvent.change(description, { target: { value: 'x'.repeat(3_000_000) } });
    fireEvent.blur(description);
    fireEvent.click(within(settings).getByRole('button', { name: 'Done' }));
    await waitFor(() =>
      expect(new URLSearchParams(source.currentSearch()).get('layout')).toMatch(/^local-draft:/),
    );
    const beforeReorder = new URLSearchParams(source.currentSearch()).get('layout');
    fireEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    await user.click(screen.getByRole('button', { name: 'Move Second left' }));
    await waitFor(() =>
      expect(new URLSearchParams(source.currentSearch()).get('layout')).not.toBe(beforeReorder),
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Board' }));
    await showLayer(user, 'Second');
    expect(shownLayer()).toBe('Second');
    const address = source.currentAddress();
    source.unmount();
    renderRoute(address, { client: new RecordingClient(), storage });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    expect(shownLayer()).toBe('Second');
  }, 60_000);

  const publishSymbolsReorder = async () => {
    const original = bundledLayout('magic-romak')!;
    const layout = `inline:${await encodeInline(original)}`;
    const href = await viewHref({
      baseHref: '/analyze',
      origin: window.location.origin,
      route: 'analyze',
      search: { layout, corpus: 'en-general', sample: '10000' },
    });
    const source = renderRoute(href, {
      client: new RecordingClient(),
      storage: new MemoryStorage(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    expect(shownLayer()).toBe('Alpha 1');
    fireEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Symbols left' }));
    await waitFor(async () => {
      const ref = new URLSearchParams(source.currentSearch()).get('layout')!;
      expect(ref).not.toBe(layout);
      expect(await decodeInline(ref.slice('inline:'.length))).toMatchObject({
        ok: true,
        layout: {
          layers: [
            expect.objectContaining({ name: 'Alpha 1' }),
            expect.objectContaining({ name: 'Alpha 2' }),
            expect.objectContaining({ name: 'Ç extension' }),
            expect.objectContaining({ name: 'Symbols' }),
            expect.objectContaining({ name: 'Numbers' }),
          ],
        },
      });
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Board' }));
    return source;
  };

  it('reopens on a layer selected after publishing a reorder of unselected layers', async () => {
    const source = await publishSymbolsReorder();
    await showLayer(userEvent.setup(), 'Symbols');
    const address = source.currentAddress();
    source.unmount();
    renderRoute(address, { client: new RecordingClient(), storage: new MemoryStorage() });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    expect(shownLayer()).toBe('Symbols');
  }, 60_000);

  it('reopens the snapshot named by Back and Forward after a reorder publishes', async () => {
    const layout = `inline:${await encodeInline(bundledLayout('magic-romak')!)}`;
    const target = {
      baseHref: '/analyze',
      origin: window.location.origin,
      route: 'analyze' as const,
      search: { layout, corpus: 'en-general', sample: '10000', layer: '3' },
    };
    const previous = await viewHref(target);
    const current = await viewHref({
      ...target,
      search: { ...target.search, layer: '2' },
    });
    const cleanStorage = { client: new RecordingClient(), storage: new MemoryStorage() };
    const source = renderRoute(current, { ...cleanStorage, historyEntries: [previous, current] });
    await screen.findByRole('region', { name: 'Layout' });
    fireEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Symbols left' }));
    await waitFor(() => {
      const ref = new URLSearchParams(source.currentSearch()).get('layout');
      expect(ref).toMatch(/^inline:/);
      expect(ref).not.toBe(layout);
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Board' }));
    await showLayer(userEvent.setup(), 'Symbols');
    const reordered = source.currentAddress();

    source.back();
    await waitFor(() => expect(shownLayer()).toBe('Numbers'));
    const original = source.currentAddress();
    source.forward();
    await waitFor(() => expect(shownLayer()).toBe('Symbols'));
    expect(source.currentAddress()).toBe(reordered);
    source.unmount();

    for (const [address, expected] of [
      [original, 'Numbers'],
      [reordered, 'Symbols'],
    ]) {
      const clean = renderRoute(address, {
        client: new RecordingClient(),
        storage: new MemoryStorage(),
      });
      await screen.findByRole('region', { name: 'Layout' });
      expect(shownLayer()).toBe(expected);
      clean.unmount();
    }
  }, 60_000);

  it.each([
    { supersededBy: 'nothing', expected: 'Symbols' },
    { supersededBy: 'Previous layer', expected: 'Ç extension' },
    { supersededBy: 'Back', expected: 'Numbers' },
  ])(
    'reopens on $expected when a pending layer choice is superseded by $supersededBy',
    async ({ supersededBy, expected }) => {
      const layout = `inline:${await encodeInline(bundledLayout('magic-romak')!)}`;
      const target = {
        baseHref: '/analyze',
        origin: window.location.origin,
        route: 'analyze' as const,
        search: { layout, corpus: 'en-general', sample: '10000', layer: '2' },
      };
      const href = await viewHref(target);
      const previous = await viewHref({
        ...target,
        search: { ...target.search, layer: '3' },
      });
      const source = renderRoute(href, {
        client: new RecordingClient(),
        storage: new MemoryStorage(),
        historyEntries: [previous, href],
      });
      await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
      expect(shownLayer()).toBe('Ç extension');
      const compression = holdNextCompression();
      fireEvent.click(screen.getByRole('tab', { name: 'Layers' }));
      fireEvent.click(screen.getByRole('button', { name: 'Move Symbols left' }));
      try {
        await compression.started;
        fireEvent.click(screen.getByRole('tab', { name: 'Board' }));
        fireEvent.click(
          within(screen.getByRole('group', { name: 'Layers' })).getByRole('button', {
            name: 'Next layer',
          }),
        );
        expect(shownLayer()).toBe('Symbols');
        expect(new URLSearchParams(source.currentSearch()).get('layout')).toMatch(/^local-draft:/);
        if (supersededBy === 'Back') source.back();
        if (supersededBy === 'Previous layer') {
          fireEvent.click(
            within(screen.getByRole('group', { name: 'Layers' })).getByRole('button', {
              name: 'Previous layer',
            }),
          );
        }
        await waitFor(() => expect(shownLayer()).toBe(expected));
      } finally {
        compression.release();
      }
      await waitFor(() =>
        expect(new URLSearchParams(source.currentSearch()).get('layout')).toMatch(/^inline:/),
      );
      expect(shownLayer()).toBe(expected);
      const address = source.currentAddress();
      source.unmount();
      renderRoute(address, { client: new RecordingClient(), storage: new MemoryStorage() });
      await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
      expect(shownLayer()).toBe(expected);
    },
    60_000,
  );

  it('keeps layer selection with the local reorder and after the draft fits again', async () => {
    useToasts.setState({ toasts: [] });
    const source = await publishSymbolsReorder();
    const setDescription = async (value: string) => {
      const settings = await openSettings();
      const description = within(settings).getByRole('textbox', { name: 'Description' });
      fireEvent.change(description, { target: { value } });
      fireEvent.blur(description);
      fireEvent.click(within(settings).getByRole('button', { name: 'Done' }));
    };
    await setDescription('x'.repeat(3_000_000));
    await waitFor(() =>
      expect(new URLSearchParams(source.currentSearch()).get('layout')).toMatch(/^local-draft:/),
    );
    const beforeReorder = new URLSearchParams(source.currentSearch()).get('layout');
    fireEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Symbols right' }));
    await waitFor(() =>
      expect(new URLSearchParams(source.currentSearch()).get('layout')).not.toBe(beforeReorder),
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Board' }));
    await showLayer(userEvent.setup(), 'Ç extension');
    const publishedAddress = source.currentAddress();
    const layers = within(screen.getByRole('group', { name: 'Layers' }));
    fireEvent.click(layers.getByRole('button', { name: 'Next layer' }));
    await waitFor(() => expect(shownLayer()).toBe('Numbers'));
    const refusedAddress = source.currentAddress();
    expect(refusedAddress).not.toBe(publishedAddress);

    // Keep the local draft in a history entry before replacing the current entry with the next edit.
    source.push(refusedAddress);
    await setDescription('Fits again');
    await waitFor(() => {
      expect(source.currentAddress()).not.toBe(refusedAddress);
      expect(new URLSearchParams(source.currentSearch()).get('layer')).toBe('3');
    });
    const repairedAddress = source.currentAddress();
    source.unmount();
    const refused = renderRoute(refusedAddress, {
      client: new RecordingClient(),
      storage: new MemoryStorage(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    expect(shownLayer()).toBe('Numbers');
    refused.unmount();
    renderRoute(repairedAddress, { client: new RecordingClient(), storage: new MemoryStorage() });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    expect(shownLayer()).toBe('Numbers');
  }, 60_000);

  it.each(['add layer', 'undo'])(
    'keeps a request-bound Analyze address in sync on %s',
    async (action) => {
      const layout =
        action === 'undo'
          ? 'colemak'
          : `inline:${await encodeInline(bundledLayout('magic-romak')!)}`;
      const target = (id: string) =>
        viewHref({
          baseHref: '/analyze',
          origin: window.location.origin,
          route: 'analyze',
          search: { layout, rules: `custom:${id}`, corpus: 'en-general', sample: '10000' },
        });
      const base = new URL(await target('r'));
      const url = new URL(
        await target('r'.repeat(7_899 - base.pathname.length - base.search.length)),
      );
      const source = renderRoute(`${url.pathname}${url.search}${url.hash}`, {
        client: new RecordingClient(),
        storage: new MemoryStorage(),
      });
      const search = () => new URLSearchParams(source.currentSearch());
      await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
      if (action === 'add layer') {
        fireEvent.click(screen.getByRole('tab', { name: 'Layers' }));
        fireEvent.change(screen.getByLabelText('New layer name'), { target: { value: 'Nav' } });
        fireEvent.click(screen.getByRole('button', { name: 'Add layer' }));
        fireEvent.click(screen.getByRole('tab', { name: 'Board' }));
        await waitFor(async () => {
          expect(await decodeInline(search().get('layout')!.slice('inline:'.length))).toMatchObject(
            {
              ok: true,
              layout: {
                layers: expect.arrayContaining([expect.objectContaining({ name: 'Nav' })]),
              },
            },
          );
          expect(shownLayer()).toBe('Alpha 1');
        });
        expect(search().has('layer')).toBe(false);
        return;
      }
      const settings = await openSettings();
      const description = within(settings).getByRole('textbox', { name: 'Description' });
      fireEvent.change(description, { target: { value: 'Draft' } });
      fireEvent.blur(description);
      fireEvent.click(within(settings).getByRole('button', { name: 'Done' }));
      await waitFor(() => expect(search().get('layout')).toMatch(/^inline:/));
      fireEvent.change(screen.getByRole('combobox', { name: 'Heat' }), {
        target: { value: 'effort' },
      });
      await waitFor(() => expect(search().get('heat')).toBe('effort'));
      const before = source.currentSearch();
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      expect(source.currentSearch()).toBe(before);
      expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled();
      expect(useToasts.getState().toasts.map(({ text }) => text)).toContainEqual(
        expect.stringMatching(/restoring this layout would make the URL too long/i),
      );
    },
    60_000,
  );

  it('offers only the Compare Analyze destination that fits the request budget', async () => {
    const layout = `inline:${await encodeInline(bundledLayout('colemak')!)}`;
    const target = async (id: string) =>
      viewHref({
        baseHref: '/compare',
        origin: window.location.origin,
        route: 'compare',
        search: {
          layout,
          b: 'qwerty',
          rules: `custom:${id}`,
          corpus: 'en-general',
          sample: '10000',
        },
      });
    const base = new URL(await target('r'));
    const id = 'r'.repeat(7_899 - base.pathname.length - base.search.length);
    const url = new URL(await target(id));
    const source = renderRoute(`${url.pathname}${url.search}${url.hash}`, {
      client: new RecordingClient(),
      storage: new MemoryStorage(),
    });
    const b = await screen.findByRole('button', { name: 'Analyze B' }, { timeout: 25_000 });
    const a = screen.getByRole('link', { name: 'Analyze A' });
    expect(new URL(a.getAttribute('href')!, url.origin).hash).toContain('layout=inline');
    expect(screen.queryByRole('link', { name: 'Analyze B' })).toBeNull();
    fireEvent.click(b);
    expect(source.currentPath()).toBe('/compare');
    expect(
      useToasts.getState().toasts.some(({ text }) => /URL would be too long/i.test(text)),
    ).toBe(true);
  }, 60_000);

  it.each(['URL limit', '2 MB limit'])(
    'keeps oversized layouts usable after %s fallback',
    async (limit) => {
      const user = userEvent.setup();
      useToasts.setState({ toasts: [] });
      const customLayout: Layout = {
        ...bundledLayout('magic-romak')!,
        id: 'mine',
        name: 'My Large Layout',
        description: limit === '2 MB limit' ? 'x'.repeat(MAX_INLINE_BYTES + 1) : noise(1_900_000),
      };
      if (limit === '2 MB limit')
        expect((await encodeInlineSnapshot(customLayout)).tooLarge).toBe(true);
      else
        expect(
          addressTooLong(
            'analyze',
            { layout: `inline:${await encodeInline(customLayout)}` },
            window.location.origin,
          ),
        ).toBe(true);

      const storage = new MemoryStorage();
      await storage.put('layouts', 'mine', toCanonicalJson(customLayout));
      const client = new RecordingClient();
      const source = renderRoute('/analyze?layout=qwerty&corpus=en-general&sample=10000', {
        client,
        storage,
      });
      await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });

      await user.selectOptions(screen.getByRole('combobox', { name: 'Layout' }), 'custom:mine');
      await waitFor(() =>
        expect(new URLSearchParams(source.currentSearch()).get('layout')).toBe('custom:mine'),
      );
      await waitFor(() => expect(client.analyses.at(-1)?.layout.name).toBe('My Large Layout'));
      expect(source.currentPath()).toBe('/analyze');
      const warning = await screen.findByRole('alert');
      expect(warning).toHaveTextContent(
        limit === '2 MB limit'
          ? /2 MB limit.*shorten/i
          : /open on this device.*shorten.*layout description/i,
      );
      await user.click(within(warning).getByRole('button', { name: 'close' }));

      const layoutRegion = screen.getByRole('region', { name: 'Layout' });
      const name = within(layoutRegion).getByLabelText('Name');
      await user.clear(name);
      await user.type(name, 'Renamed Large Layout');
      await user.click(within(layoutRegion).getByRole('button', { name: 'Save' }));
      await waitFor(async () => {
        expect(new URLSearchParams(source.currentSearch()).get('layout')).toBe(
          'custom:renamed-large-layout',
        );
        expect((await storage.list('layouts')).map(({ id }) => id)).toEqual([
          'renamed-large-layout',
        ]);
      });

      await openSettings();
      const description = screen.getByRole('textbox', { name: 'Description' });
      await user.clear(description);
      await user.type(description, 'short');
      await user.click(screen.getByRole('button', { name: 'Done' }));
      await waitFor(() =>
        expect(new URLSearchParams(source.currentSearch()).get('layout')).toMatch(/^inline:/),
      );

      await user.click(screen.getByRole('button', { name: 'Undo' }));
      await waitFor(() =>
        expect(new URLSearchParams(source.currentSearch()).get('layout')).toBe(
          'custom:renamed-large-layout',
        ),
      );
      expect(await screen.findByRole('region', { name: 'Layout' })).toBeInTheDocument();

      await showLayer(user, 'Alpha 2');
      await user.click(screen.getByRole('button', { name: 'Compare' }));
      await screen.findByRole('group', { name: 'Layers of A' }, { timeout: 25_000 });
      expect(shownLayer('Layers of A')).toBe('Alpha 2');
      await waitFor(() => {
        expect(source.currentPath()).toBe('/compare');
        expect(new URLSearchParams(source.currentSearch()).get('layout')).toBe(
          'custom:renamed-large-layout',
        );
      });
    },
    120_000,
  );

  it('opens a saved layout over the 2 MB limit in Analyze by its local ID', async () => {
    const storage = new MemoryStorage();
    await storage.put(
      'layouts',
      'mine',
      toCanonicalJson({
        ...bundledLayout('colemak')!,
        id: 'mine',
        name: 'My Large Layout',
        description: 'x'.repeat(2_000_001),
      }),
    );
    const client = new RecordingClient();
    const source = renderRoute('/analyze?layout=qwerty&corpus=en-general&sample=10000', {
      client,
      storage,
    });
    await userEvent.selectOptions(
      await screen.findByRole('combobox', { name: 'Layout' }),
      'custom:mine',
    );
    await waitFor(() => {
      expect(new URLSearchParams(source.currentSearch()).get('layout')).toBe('custom:mine');
      expect(client.analyses.at(-1)?.layout.name).toBe('My Large Layout');
    });
  }, 60_000);

  it('opens an oversized unsaved edit in Compare without losing it', async () => {
    const storage = new MemoryStorage();
    await storage.put(
      'layouts',
      'mine',
      toCanonicalJson({
        ...bundledLayout('qwerty')!,
        id: 'mine',
        name: 'Large layout',
        description: 'x'.repeat(2_000_001),
      }),
    );
    const client = new RecordingClient();
    const source = renderRoute('/analyze?layout=custom:mine&corpus=en-general&sample=10000', {
      client,
      storage,
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await dragKey('LTP', 'LTR');
    await screen.findByText('unsaved');
    const edited = client.analyses.at(-1)?.layout;
    await userEvent.click(screen.getByRole('button', { name: 'Compare' }));
    await screen.findByRole('group', { name: 'Layers of A' }, { timeout: 25_000 });
    expect(source.currentPath()).toBe('/compare');
    expect(new URLSearchParams(source.currentSearch()).get('layout')).toMatch(/^local-draft:/);
    await waitFor(() =>
      expect(
        client.analyses.filter(({ layout }) => layout.name === 'Large layout').length,
      ).toBeGreaterThan(1),
    );
    expect(
      client.analyses.some(({ layout }) => JSON.stringify(layout) === JSON.stringify(edited)),
    ).toBe(true);
  }, 60_000);

  it('keeps an edit when leaving and returning while its encoding is pending', async () => {
    const user = userEvent.setup();
    const client = new RecordingClient();
    const source = renderRoute('/analyze?layout=qwerty&corpus=en-general&sample=10000', {
      client,
      storage: new MemoryStorage(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    const compression = holdNextCompression();
    await dragKey('LTP', 'LTR');
    await screen.findByText('unsaved');
    await compression.started;
    const edited = client.analyses.at(-1)?.layout;
    const beforeNavigation = client.analyses.length;
    try {
      await user.click(screen.getAllByRole('link', { name: 'Library' })[0]);
      await waitFor(() => expect(source.currentPath()).toBe('/library'));
      source.back();
    } finally {
      compression.release();
    }
    await compression.finished;
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await waitFor(() => expect(screen.getByText('unsaved')).toBeInTheDocument());
    await waitFor(() =>
      expect(
        client.analyses
          .slice(beforeNavigation)
          .some(({ layout }) => JSON.stringify(layout) === JSON.stringify(edited)),
      ).toBe(true),
    );
  }, 60_000);

  it.each([null, 'mine'])(
    'shares a local Compare draft with its stored identity (%s)',
    async (storedId) => {
      const user = userEvent.setup();
      const layout = { ...bundledLayout('qwerty')!, name: 'Local draft' };
      const ref = keepLocalDraft({ layout, storedId, source: null, unsaved: true });
      const writeText = vi.fn(async (_text: string) => {});
      vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
      renderRoute(`/compare?layout=${encodeURIComponent(ref)}&b=qwerty&corpus=en-general`, {
        storage: new MemoryStorage(),
        client: new RecordingClient(),
      });
      await screen.findByRole('group', { name: 'Layers of A' }, { timeout: 25_000 });
      await screen.findByRole('group', { name: 'Layers of B' }, { timeout: 25_000 });
      await pressShare(user);
      await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
      const target = new URL(writeText.mock.calls[0]?.[0] ?? '');
      const inline = new URLSearchParams(target.hash.slice(1)).get('layout');
      expect(inline).toMatch(/^inline:/);
      const decoded = await decodeInline(inline!.slice('inline:'.length));
      expect(decoded).toMatchObject({
        ok: true,
        layout: { name: 'Local draft' },
      });
      if (!decoded.ok) throw new Error('Expected a layout');
      expect(decoded.layout.id).toBe(storedId ?? undefined);
    },
    60_000,
  );

  it('opens a local Compare draft in Analyze with its edits still unsaved', async () => {
    const ref = keepLocalDraft({
      layout: { ...bundledLayout('magic-romak')!, name: 'Local draft' },
      storedId: null,
      source: { kind: 'bundled', id: 'magic-romak' },
      unsaved: true,
    });
    const source = renderRoute(
      `/compare?layout=${encodeURIComponent(ref)}&b=qwerty&layerA=1&corpus=en-general`,
      { storage: new MemoryStorage(), client: new RecordingClient() },
    );
    await screen.findByRole('group', { name: 'Layers of A' });
    await userEvent.click(screen.getByRole('link', { name: 'Analyze A' }));
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    expect(source.currentPath()).toBe('/analyze');
    expect(shownLayer()).toBe('Alpha 2');
    expect(screen.getByText('unsaved')).toBeInTheDocument();
  }, 60_000);

  it('does not share a stale Compare capture when a layout changes during encoding', async () => {
    const user = userEvent.setup();
    const ref = keepLocalDraft({
      layout: { ...bundledLayout('qwerty')!, name: 'Local draft' },
      storedId: null,
      source: null,
      unsaved: true,
    });
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderRoute(`/compare?layout=${encodeURIComponent(ref)}&b=qwerty&corpus=en-general`, {
      storage: new MemoryStorage(),
      client: new RecordingClient(),
    });
    await screen.findByRole('group', { name: 'Layers of A' });
    await screen.findByRole('group', { name: 'Layers of B' });
    const compression = holdNextCompression();
    await pressShare(user, true);
    await compression.started;
    try {
      await user.selectOptions(screen.getByRole('combobox', { name: 'Layout B' }), 'colemak');
    } finally {
      compression.release();
    }
    await compression.finished;
    await waitFor(() => expect(screen.getByRole('button', { name: 'Share' })).toBeEnabled());
    expect(writeText).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/view changed while the image was prepared/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
  }, 60_000);

  it('does not share a Compare layout replaced in storage during encoding', async () => {
    const user = userEvent.setup();
    const oldStorage = new MemoryStorage();
    const newStorage = new MemoryStorage();
    const layout = bundledLayout('qwerty')!;
    await oldStorage.put(
      'layouts',
      'mine',
      toCanonicalJson({ ...layout, id: 'mine', name: 'Old' }),
    );
    await newStorage.put(
      'layouts',
      'mine',
      toCanonicalJson({ ...layout, id: 'mine', name: 'New' }),
    );
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const source = renderRoute('/compare?layout=custom:mine&b=qwerty&corpus=en-general', {
      storage: oldStorage,
      client: new RecordingClient(),
    });
    await screen.findByText('A: Old');
    await screen.findByRole('group', { name: 'Layers of B' });
    const compression = holdNextCompression();
    await pressShare(user, true);
    await compression.started;
    try {
      source.swapStorage(newStorage);
      await screen.findByText('A: New');
    } finally {
      compression.release();
    }
    await compression.finished;
    await waitFor(() => expect(screen.getByRole('button', { name: 'Share' })).toBeEnabled());
    expect(writeText).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/view changed while the image was prepared/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
  }, 60_000);

  it('does not let a pending Analyze pick survive Back and Forward before effects run', async () => {
    const user = userEvent.setup();
    const target = '/analyze?corpus=en-general&layout=qwerty&sample=10000';
    const ordinary = '/analyze?corpus=en-general&layout=magic-romak&sample=10000';
    const storage = new MemoryStorage();
    await storage.put('layouts', 'mine', {
      ...toCanonicalJson(bundledLayout('colemak')!),
      id: 'mine',
      name: 'My Layout',
    });
    let releaseRead = () => {};
    let signalReadStarted = () => {};
    const readStarted = new Promise<void>((resolve) => {
      signalReadStarted = resolve;
    });
    const readMayFinish = new Promise<void>((resolve) => {
      releaseRead = resolve;
    });
    const originalGet = storage.get.bind(storage);
    vi.spyOn(storage, 'get').mockImplementation(async (collection, id) => {
      if (collection === 'layouts' && id === 'mine') {
        signalReadStarted();
        await readMayFinish;
      }
      return originalGet(collection, id);
    });
    const source = renderRoute(target, {
      client: new RecordingClient(),
      storage,
      historyEntries: [ordinary, target],
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });

    await user.selectOptions(screen.getByRole('combobox', { name: 'Layout' }), 'custom:mine');
    await readStarted;

    source.backAndForward();
    releaseRead();
    await waitFor(() => {
      expect(source.currentPath()).toBe('/analyze');
      expect(new URLSearchParams(source.currentSearch()).get('layout')).toBe('qwerty');
    });
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(new URLSearchParams(source.currentSearch()).get('layout')).toBe('qwerty');
    expect(screen.queryByRole('alert')).toBeNull();
  }, 60_000);

  it('shares Compare layouts in their original order with each selected layer restored', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const source = renderRoute(
      '/compare?layout=magic-romak&b=rsthd&corpus=pt-br-general&sample=10000&layer=2',
      { storage: new MemoryStorage() },
    );
    await screen.findByRole('group', { name: 'Layers of A' });
    await screen.findByRole('group', { name: 'Layers of B' });
    await showLayer(user, 'Alpha 2', 'Layers of A');
    await showLayer(user, 'Symbols', 'Layers of B');

    await pressShare(user);
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    const target = new URL(writeText.mock.calls[0]?.[0] ?? '');
    expect(target.searchParams.get('layout')).toBe('magic-romak');
    expect(target.searchParams.get('b')).toBe('rsthd');
    expect(target.searchParams.get('layerA')).toBe('1');
    // RSTHD's layers are Base, Symbols and Numbers: Symbols is the second, index 1.
    expect(target.searchParams.get('layerB')).toBe('1');
    expect(target.searchParams.has('layer')).toBe(false);
    source.unmount();

    renderRoute(`${target.pathname}${target.search}${target.hash}`, {
      storage: new MemoryStorage(),
    });
    await screen.findByRole('group', { name: 'Layers of A' });
    await screen.findByRole('group', { name: 'Layers of B' });
    await waitFor(() => expect(shownLayer('Layers of A')).toBe('Alpha 2'));
    expect(shownLayer('Layers of B')).toBe('Symbols');
  }, 60_000);

  it('snapshots both currently loaded custom Compare layouts without using stale local references', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const storage = new MemoryStorage();
    const left = {
      ...toCanonicalJson(bundledLayout('qwerty')!),
      id: 'left-layout',
      name: 'Left custom',
      description: `Left snapshot ${'a'.repeat(1_100_000)}`,
    };
    const right = {
      ...toCanonicalJson(bundledLayout('colemak')!),
      id: 'right-layout',
      name: 'Right custom',
      description: `Right snapshot ${'b'.repeat(1_100_000)}`,
    };
    await storage.put('layouts', 'left-layout', left);
    await storage.put('layouts', 'right-layout', right);
    const source = renderRoute(
      '/compare?layout=custom%3Aleft-layout&b=custom%3Aright-layout&corpus=en-general&sample=10000',
      { storage },
    );
    await screen.findByRole('group', { name: 'Layers of A' });
    await screen.findByRole('group', { name: 'Layers of B' });
    await screen.findByText('A: Left custom');
    await screen.findByText('B: Right custom');

    await pressShare(user);
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    const target = new URL(writeText.mock.calls[0]?.[0] ?? '');
    expect((target.pathname + target.search).length).toBeLessThan(7_900);
    expect(target.search).not.toContain('inline');
    const fragment = new URLSearchParams(target.hash.slice(1));
    const refA = fragment.get('layout') ?? '';
    const refB = fragment.get('b') ?? '';
    expect(refA).toMatch(/^inline:/);
    expect(refB).toMatch(/^inline:/);
    const [decodedA, decodedB] = await Promise.all([
      decodeInline(refA.slice('inline:'.length)),
      decodeInline(refB.slice('inline:'.length)),
    ]);
    expect(decodedA).toMatchObject({ ok: true, layout: { name: 'Left custom' } });
    expect(decodedB).toMatchObject({ ok: true, layout: { name: 'Right custom' } });
    if (decodedA.ok) expect(decodedA.layout.description).toHaveLength(1_100_014);
    if (decodedB.ok) expect(decodedB.layout.description).toHaveLength(1_100_015);
    source.unmount();

    renderRoute(`${target.pathname}${target.search}${target.hash}`, {
      storage: new MemoryStorage(),
    });
    expect(await screen.findByText('A: Left custom')).toBeInTheDocument();
    expect(await screen.findByText('B: Right custom')).toBeInTheDocument();
  }, 60_000);

  it('keeps custom Compare references compact until Share captures their contents', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const storage = new MemoryStorage();
    await storage.put('layouts', 'left-layout', {
      ...toCanonicalJson(bundledLayout('qwerty')!),
      id: 'left-layout',
      name: 'Left custom',
    });
    await storage.put('layouts', 'right-layout', {
      ...toCanonicalJson(bundledLayout('colemak')!),
      id: 'right-layout',
      name: 'Right custom',
    });
    const source = renderRoute(
      '/compare?layout=custom%3Aleft-layout&b=custom%3Aright-layout&corpus=en-general&sample=10000',
      { storage },
    );
    await screen.findByText('A: Left custom');
    await screen.findByText('B: Right custom');
    expect(new URLSearchParams(source.currentSearch()).get('layout')).toBe('custom:left-layout');
    expect(new URLSearchParams(source.currentSearch()).get('b')).toBe('custom:right-layout');
    await pressShare(user);
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    const target = new URL(writeText.mock.calls[0]?.[0] ?? '');
    expect(new URLSearchParams(target.hash.slice(1)).get('layout')).toMatch(/^inline:/);
    expect(new URLSearchParams(target.hash.slice(1)).get('b')).toMatch(/^inline:/);
    expect(await screen.findByRole('alert')).toHaveTextContent(/copied the link/i);

    source.unmount();
    renderRoute(`${target.pathname}${target.search}${target.hash}`, {
      storage: new MemoryStorage(),
    });
    expect(await screen.findByText('A: Left custom')).toBeInTheDocument();
    expect(await screen.findByText('B: Right custom')).toBeInTheDocument();
  }, 60_000);

  async function expectMissingRules(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('tab', { name: 'Image' }));
    const panel = screen.getByRole('tabpanel', { name: 'Image' });
    await waitFor(() => expect(panel).toHaveTextContent(/rule set .* is not saved here/i));
    expect(panel).not.toHaveTextContent(/waiting|both layouts must load/i);
  }

  it('shares a loaded layout while its rule set is missing, and the link holds no setting', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderRoute(
      '/analyze?layout=magic-romak&layer=1&corpus=en-general&corpus2=pt-br-general&mix=65' +
        '&rules=custom:missing&case=model&text=sym&space=1&heat=effort&sample=10000&off=adaptive',
      { client: new RecordingClient(), storage: new MemoryStorage() },
    );
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await waitFor(() => expect(shownLayer()).toBe('Alpha 2'));

    await pressShare(user);
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    const shared = new URL(writeText.mock.calls[0]?.[0] ?? '');
    expect([...shared.searchParams.keys()].sort()).toEqual(['layer', 'layout', 'share']);
    expect(shared.searchParams.get('layout')).toBe('magic-romak');
    expect(shared.searchParams.get('layer')).toBe('1');
    await expectMissingRules(user);
    expect(shared.hash).toBe('');
  }, 60_000);

  const MIXED = 'corpus=custom:missing&corpus2=custom:other&mix=40&rules=custom:missing';
  it.each([
    ['analyze', 'a custom text that is missing', 'corpus=custom:missing'],
    ['analyze', 'a missing text mixed with another and a missing rule set', MIXED],
    ['compare', 'a rule set that is missing', 'rules=custom:missing'],
    ['compare', 'a custom text that is missing', 'corpus=custom:missing'],
    ['compare', 'a missing text mixed with another and a missing rule set', MIXED],
  ] as const)(
    'shares the loaded layouts and layers of %s while the sender has %s, holding no setting',
    async (route, _state, settings) => {
      const user = userEvent.setup();
      const writeText = vi.fn(async (_text: string) => {});
      vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
      const analyze = route === 'analyze';
      renderRoute(
        analyze
          ? `/analyze?layout=magic-romak&layer=1&${settings}&sample=10000&heat=effort`
          : `/compare?layout=magic-romak&b=rsthd&layerA=1&layerB=1&${settings}&sample=10000&heat=effort`,
        { client: new RecordingClient(), storage: new MemoryStorage() },
      );
      if (analyze) {
        await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
        await waitFor(() => expect(shownLayer()).toBe('Alpha 2'));
      } else {
        await screen.findByRole('group', { name: 'Layers of A' }, { timeout: 25_000 });
        await screen.findByRole('group', { name: 'Layers of B' });
        await waitFor(() => expect(shownLayer('Layers of A')).toBe('Alpha 2'));
        expect(shownLayer('Layers of B')).toBe('Symbols');
      }

      await pressShare(user);
      await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
      const shared = new URL(writeText.mock.calls[0]?.[0] ?? '');
      expect([...shared.searchParams.keys()].sort()).toEqual(
        analyze ? ['layer', 'layout', 'share'] : ['b', 'layerA', 'layerB', 'layout', 'share'],
      );
      expect(shared.searchParams.get('layout')).toBe('magic-romak');
      if (!analyze) expect(shared.searchParams.get('b')).toBe('rsthd');
      if (settings === 'rules=custom:missing') await expectMissingRules(user);
      expect(shared.hash).toBe('');
    },
    60_000,
  );

  it('opens RSTHD’s published links on its Symbols layer', async () => {
    const analyze = renderRoute('/analyze?layer=1&layout=rsthd&share=1', {
      client: new RecordingClient(),
      storage: new MemoryStorage(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await waitFor(() => expect(shownLayer()).toBe('Symbols'));
    analyze.unmount();

    renderRoute('/compare?b=rsthd&layerA=1&layerB=1&layout=rsthd&share=1', {
      client: new RecordingClient(),
      storage: new MemoryStorage(),
    });
    await screen.findByRole('group', { name: 'Layers of A' }, { timeout: 25_000 });
    await screen.findByRole('group', { name: 'Layers of B' });
    await waitFor(() => expect(shownLayer('Layers of A')).toBe('Symbols'));
    expect(shownLayer('Layers of B')).toBe('Symbols');
  }, 60_000);

  it('opens a shared edit with its layer on the reader’s own defaults, whatever the sender chose', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const sender = renderRoute(
      '/analyze?layout=magic-romak&layer=1&corpus=pt-br-general&heat=effort&sample=10000',
      { client: new RecordingClient(), storage: new MemoryStorage() },
    );
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await dragKey('LTR', 'LTM');
    await screen.findByText('unsaved');
    await pressShare(user);
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    const link = new URL(writeText.mock.calls[0]?.[0] ?? '');
    expect(link.searchParams.get('share')).toBe('1');
    expect(link.searchParams.get('layer')).toBe('1');
    expect(new URLSearchParams(link.hash.slice(1)).get('layout')).toMatch(/^inline:/);
    for (const setting of ['corpus', 'heat', 'sample', 'rules'])
      expect(link.href).not.toContain(`${setting}=`);
    sender.unmount();

    const client = new RecordingClient();
    const reader = renderRoute(`${link.pathname}${link.search}${link.hash}`, {
      client,
      storage: new MemoryStorage(),
    });
    await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
    await waitFor(() => expect(shownLayer()).toBe('Alpha 2'));
    expect(await screen.findByText('unsaved')).toBeInTheDocument();
    const opened = new URLSearchParams(reader.currentSearch());
    expect(opened.has('share')).toBe(false);
    expect(opened.has('corpus')).toBe(false);
    expect(opened.has('heat')).toBe(false);
    await waitFor(() => expect(client.analyses.length).toBeGreaterThan(0));
    expect(client.analyses.at(-1)?.settings.corpus).toBe('en-general');
    expect(client.analyses.at(-1)?.settings.corpus2).toBeNull();
  }, 90_000);

  it.each([
    ['an unknown field', '/analyze?unexpected=x&layout=qwerty&share=1'],
    ['a repeated setting', '/analyze?corpus=x&corpus=y&layout=qwerty&share=1'],
    ['a layer the layout does not have', '/analyze?layer=31&layout=qwerty&share=1'],
    ['a layout this site does not have', '/analyze?layout=no-such-layout&share=1'],
    ['a layout it cannot read', `/analyze?share=1#layout=${encodeURIComponent('inline:AAAA')}`],
    ['a second Layout A', '/analyze?layout=qwerty&layout=romak&share=1'],
    ['a Layout B that is missing', '/compare?layout=qwerty&share=1'],
  ])(
    'refuses a share link with %s, and opens nothing',
    async (_what, address) => {
      renderRoute(address, { client: new RecordingClient(), storage: new MemoryStorage() });
      expect(await screen.findByRole('alert', {}, { timeout: 25_000 })).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Layout' })).not.toBeInTheDocument();
      expect(screen.queryByRole('group', { name: 'Layers of A' })).not.toBeInTheDocument();
    },
    60_000,
  );

  it('opens a mixed public and custom comparison in order, each side on its own layer', async () => {
    const user = userEvent.setup();
    const custom = `inline:${await encodeInline({
      ...bundledLayout('rsthd')!,
      id: 'mine',
      name: 'Mine',
    } as Layout)}`;
    const href = await viewHref({
      route: 'compare',
      search: { layout: 'magic-romak', b: custom, layerA: '1', layerB: '1', share: '1' },
    });
    const link = new URL(href);
    const reader = renderRoute(`${link.pathname}${link.search}${link.hash}`, {
      client: new RecordingClient(),
      storage: new MemoryStorage(),
    });
    await screen.findByRole('group', { name: 'Layers of A' }, { timeout: 25_000 });
    await waitFor(() => expect(shownLayer('Layers of A')).toBe('Alpha 2'));
    await screen.findByRole('group', { name: 'Layers of B' }, { timeout: 25_000 });
    await waitFor(() => expect(shownLayer('Layers of B')).toBe('Symbols'));
    expect(await screen.findByText('A: Magic Romak')).toBeInTheDocument();
    expect(await screen.findByText('B: Mine')).toBeInTheDocument();
    await showLayer(user, 'Alpha 1', 'Layers of A');
    expect(shownLayer('Layers of B')).toBe('Symbols');
    const opened = new URLSearchParams(reader.currentSearch());
    expect(opened.has('share')).toBe(false);
    expect(opened.get('layout')).toBe('magic-romak');
  }, 90_000);
});

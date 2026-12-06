import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryStorage } from '../test/memory-storage.js';
import { renderRoute } from '../test/render.js';

const catalog = vi.hoisted(() => ({
  value: { layouts: ['qwerty'], compares: ['qwerty/colemak'] } as {
    layouts: string[];
    compares: string[];
  } | null,
}));
vi.mock('../url/published-catalog.js', () => ({ publishedCatalog: async () => catalog.value }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function share(route: string) {
  const user = userEvent.setup();
  const writeText = vi.fn(async (_text: string) => {});
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  renderRoute(route, { storage: new MemoryStorage() });
  await screen.findByRole('button', { name: 'Share link' }, { timeout: 25_000 });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Share link' })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: 'Share link' }));
  return writeText;
}

describe('Share on a public view', () => {
  it('copies the public address of an unchanged bundled layout on every default', async () => {
    const writeText = await share('/analyze?layout=qwerty&corpus=pt-br-general');
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith('https://layerbench.github.io/layout/qwerty/'),
    );
  }, 60_000);

  it('copies the public address of two unchanged layouts in their order', async () => {
    const writeText = await share('/compare?layout=qwerty&b=colemak&corpus=pt-br-general');
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        'https://layerbench.github.io/compare/qwerty/colemak/',
      ),
    );
  }, 60_000);

  it('opens the dialog instead for a non-default setting', async () => {
    const writeText = await share('/analyze?layout=qwerty&corpus=pt-br-general&heat=sfb');
    expect(await screen.findByLabelText('Regular link')).toBeInTheDocument();
    expect(writeText).not.toHaveBeenCalled();
  }, 60_000);

  it('offers the portable link, not a public one, while the page is not published', async () => {
    catalog.value = null;
    const writeText = await share('/analyze?layout=qwerty&corpus=pt-br-general');
    expect(await screen.findByLabelText('Regular link')).toBeInTheDocument();
    expect(screen.getByText(/not published yet/i)).toBeInTheDocument();
    expect(writeText).not.toHaveBeenCalled();
  }, 60_000);
});

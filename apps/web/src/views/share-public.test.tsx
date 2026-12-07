import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dragKey } from '../test/analyze-editing.js';
import { showLayer } from '../test/layers.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { renderRoute } from '../test/render.js';

const catalog = vi.hoisted(() => ({
  value: { layouts: ['qwerty'], compares: ['qwerty/colemak', 'qwerty/magic-romak'] } as {
    layouts: string[];
    compares: string[];
  } | null,
}));
vi.mock('../url/published-catalog.js', () => ({ publishedCatalog: async () => catalog.value }));

const published = { layouts: ['qwerty'], compares: ['qwerty/colemak', 'qwerty/magic-romak'] };

afterEach(() => {
  catalog.value = published;
  cleanup();
  vi.unstubAllGlobals();
});

type User = ReturnType<typeof userEvent.setup>;

async function open(route: string) {
  const user = userEvent.setup();
  const writeText = vi.fn(async (_text: string) => {});
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  renderRoute(route, { storage: new MemoryStorage() });
  await screen.findByRole('button', { name: 'Share link' }, { timeout: 25_000 });
  return { user, writeText };
}

async function press(user: User) {
  await waitFor(() => expect(screen.getByRole('button', { name: 'Share link' })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: 'Share link' }));
}

async function share(route: string) {
  const { user, writeText } = await open(route);
  await press(user);
  return writeText;
}

/** Close the dialog a non-public view opened, so the next press starts clean. */
async function closeDialog(user: User) {
  await user.click(screen.getByRole('button', { name: 'Close' }));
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

  const qwertyUrl = 'https://layerbench.github.io/layout/qwerty/';

  it('is not public right after an edit, and is again once the edit is undone', async () => {
    const { user, writeText } = await open('/analyze?layout=qwerty&corpus=pt-br-general');
    await dragKey('LTP', 'LTR');
    await screen.findByText('unsaved');
    await press(user);
    expect(await screen.findByLabelText('Regular link')).toBeInTheDocument();
    expect(writeText).not.toHaveBeenCalledWith(qwertyUrl);
    await closeDialog(user);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(screen.queryByText('unsaved')).not.toBeInTheDocument());
    await press(user);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(qwertyUrl));
  }, 60_000);

  it('is not public right after a setting change, and is again once it is restored', async () => {
    const { user, writeText } = await open('/analyze?layout=qwerty&corpus=pt-br-general');
    await user.selectOptions(screen.getByLabelText('Heat'), 'sfb');
    await press(user);
    expect(await screen.findByLabelText('Regular link')).toBeInTheDocument();
    expect(writeText).not.toHaveBeenCalledWith(qwertyUrl);
    await closeDialog(user);

    await user.selectOptions(screen.getByLabelText('Heat'), 'usage');
    await press(user);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(qwertyUrl));
  }, 60_000);

  it('is not public while a Compare side shows another layer, and is again once restored', async () => {
    const { user, writeText } = await open(
      '/compare?layout=qwerty&b=magic-romak&corpus=pt-br-general',
    );
    const pair = 'https://layerbench.github.io/compare/qwerty/magic-romak/';
    await screen.findByRole('group', { name: 'Layers of B' });
    await user.click(
      within(screen.getByRole('group', { name: 'Layers of B' })).getByRole('button', {
        name: 'Next layer',
      }),
    );
    await press(user);
    expect(await screen.findByLabelText('Regular link')).toBeInTheDocument();
    expect(writeText).not.toHaveBeenCalledWith(pair);
    await closeDialog(user);

    await showLayer(user, 'Alpha 1', 'Layers of B');
    await press(user);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(pair));
  }, 60_000);
});

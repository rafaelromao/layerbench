import { bundledLayout, compileLayout } from '@layerbench/core';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGitHubSession } from '../auth/github-session.js';
import type { ShareTarget } from '../url/share-decision.js';
import * as links from './image-link.js';
import { type ShareImage, ShareImageDialog, type ShareLinkSource } from './ShareImageDialog.js';
import * as card from './share-card.js';

vi.mock('./share-card.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./share-card.js')>();
  return {
    ...real,
    composeCard: vi.fn(real.composeCard),
    renderPng: vi.fn(async () => new Blob(['png'], { type: 'image/png' })),
    downloadBlob: vi.fn(),
    copyImage: vi.fn(async () => {}),
    canCopyImage: vi.fn(() => true),
  };
});
vi.mock('./image-link.js', () => ({
  createdImageLink: vi.fn(() => null),
  createImageLink: vi.fn(),
}));

const qwerty = bundledLayout('qwerty');
if (!qwerty) throw new Error('no Qwerty');
const compiled = compileLayout(qwerty);
const image: ShareImage = {
  boards: [
    {
      tag: null,
      layout: { name: 'Qwerty', author: 'Ana' },
      compiled,
      typed: compiled,
      layers: [{ name: 'Base', heat: { 0: 1 }, share: 0.9 }],
      layerTotal: 1,
      summary: [],
      unsaved: false,
      combos: true,
    },
  ],
  heat: 'Usage',
  heatNote: null,
  settings: 'English',
};
const PORTABLE = 'https://layerbench.github.io/analyze?share=1';
const TARGET: ShareTarget = {
  portable: PORTABLE,
  decision: { kind: 'snapshot', reason: 'custom' },
};
const SHORT = 'https://layerbench.github.io/?share=Ab3dE9';

const open = (source: ShareLinkSource | undefined) =>
  render(<ShareImageDialog image={image} linkSource={source} onClose={() => {}} />);
const source = (over: Partial<ShareLinkSource> = {}): ShareLinkSource => ({
  createTarget: vi.fn(async () => TARGET),
  ...over,
});
/** The text of the card in the preview. */
async function previewSvg(): Promise<string> {
  const img = await screen.findByRole('img', { name: /Preview of the image/ });
  const src = img.getAttribute('src') ?? '';
  return decodeURIComponent(src.slice(src.indexOf(',') + 1));
}
const lastLink = () => vi.mocked(card.composeCard).mock.calls.at(-1)?.[0].link;

beforeEach(() => {
  vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
  vi.mocked(card.composeCard).mockClear();
  vi.mocked(links.createImageLink).mockReset();
  vi.mocked(links.createdImageLink).mockReturnValue(null);
  useGitHubSession.setState({ status: 'signed-in' });
});
afterEach(() => {
  vi.unstubAllEnvs();
  useGitHubSession.setState({ status: 'unknown' });
});

describe('the link on an exported image', () => {
  it('prints no address and publishes nothing when the preview opens', async () => {
    open(source());
    const svg = await previewSvg();
    expect(svg).not.toContain('layerbench.github.io');
    expect(links.createImageLink).not.toHaveBeenCalled();
    expect(lastLink()).toBeNull();
  });

  it('publishes only when asked, then prints the whole address the preview and the PNG share', async () => {
    vi.mocked(links.createImageLink).mockResolvedValue({ ok: true, url: SHORT });
    open(source());
    await userEvent.click(await screen.findByRole('button', { name: 'Create short link' }));
    expect(links.createImageLink).toHaveBeenCalledExactlyOnceWith(PORTABLE);
    await waitFor(async () => expect(await previewSvg()).toContain(SHORT));
    await waitFor(() => expect(lastLink()).toBe(SHORT));
    // The PNG offered is the one of the card that shows the link.
    await waitFor(() => expect(card.renderPng).toHaveBeenLastCalledWith(expect.anything()));
    const rendered = vi.mocked(card.renderPng).mock.calls.at(-1)?.[0];
    expect(rendered?.svg).toContain(SHORT);
  });

  it('discloses what publishing means before it is done', async () => {
    open(source());
    expect(await screen.findByText(/public and unlisted/)).toBeInTheDocument();
    expect(screen.getByText(/Nothing is published unless you create it here/)).toBeInTheDocument();
  });

  it('reuses a link made for the exact target, and prints it only when chosen', async () => {
    vi.mocked(links.createdImageLink).mockReturnValue(SHORT);
    open(source());
    const box = await screen.findByRole('checkbox', { name: 'Print the link to this view' });
    expect(screen.queryByRole('button', { name: 'Create short link' })).toBeNull();
    expect(await previewSvg()).not.toContain(SHORT);
    await userEvent.click(box);
    await waitFor(async () => expect(await previewSvg()).toContain(SHORT));
    expect(links.createImageLink).not.toHaveBeenCalled();
  });

  it('prints a static public address with no sign-in or publication', async () => {
    useGitHubSession.setState({ status: 'signed-out' });
    const pub = 'https://layerbench.github.io/compare/qwerty/colemak/';
    open(
      source({
        createTarget: async () => ({ portable: PORTABLE, decision: { kind: 'public', url: pub } }),
      }),
    );
    await userEvent.click(await screen.findByRole('checkbox', { name: /Print the link/ }));
    await waitFor(async () => expect(await previewSvg()).toContain(pub));
    expect(links.createImageLink).not.toHaveBeenCalled();
  });

  it('asks a signed-out user to sign in, and still exports without a link', async () => {
    useGitHubSession.setState({ status: 'signed-out' });
    open(source());
    expect(await screen.findByRole('button', { name: 'Sign in with GitHub' })).toBeInTheDocument();
    expect(await previewSvg()).not.toContain('layerbench.github.io');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download PNG' })).toBeEnabled());
  });

  it('says why a view with no link cannot have one (a custom corpus), and exports without', async () => {
    open(
      source({
        createTarget: async () => {
          throw new Error('A custom text cannot be shared.');
        },
      }),
    );
    expect(await screen.findByText(/A custom text cannot be shared\./)).toBeInTheDocument();
    expect(screen.getByText(/exported without a link/)).toBeInTheDocument();
    expect(await previewSvg()).not.toContain('layerbench.github.io');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download PNG' })).toBeEnabled());
  });

  it('says a link could not be made and keeps the image without one', async () => {
    vi.mocked(links.createImageLink).mockResolvedValue({
      ok: false,
      error: 'You have created ten links today. Try again tomorrow (UTC).',
    });
    open(source());
    await userEvent.click(await screen.findByRole('button', { name: 'Create short link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/ten links today/);
    expect(await previewSvg()).not.toContain('layerbench.github.io');
    expect(lastLink()).toBeNull();
  });

  it('says short links are unavailable when sharing is off', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'false');
    open(source());
    expect(await screen.findByText(/Short links are unavailable/)).toBeInTheDocument();
  });

  it('does not make a new link for a cosmetic choice such as All layers or the credit', async () => {
    const target = vi.fn(async () => TARGET);
    vi.mocked(links.createdImageLink).mockReturnValue(SHORT);
    open({ createTarget: target });
    await userEvent.click(await screen.findByRole('checkbox', { name: /Print the link/ }));
    await waitFor(() => expect(lastLink()).toBe(SHORT));
    expect(target).toHaveBeenCalledTimes(1);
    expect(links.createImageLink).not.toHaveBeenCalled();
  });

  it('has no link controls without a source', async () => {
    open(undefined);
    await previewSvg();
    expect(screen.queryByText('Link on the image')).toBeNull();
  });
});

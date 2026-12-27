import { bundledLayout, compileLayout } from '@layerbench/core';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import * as auth from '../auth/github-session.js';
import { type FrozenLink, freezeLink } from '../sharing/link-choice.js';
import { sharePublication } from '../sharing/publication.js';
import { ShortLinkControl } from '../sharing/ShortLinkControl.js';
import { encodeInlineSnapshot } from '../url/inline.js';
import { captureShareOffer, type ShareOffer } from '../url/share-offer.js';
import { type ShareImage, ShareImagePanel } from './ShareImagePanel.js';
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

const qwerty = bundledLayout('qwerty');
if (!qwerty) throw new Error('no Qwerty');
const compiled = compileLayout(qwerty);
const base: ShareImage = {
  boards: [
    {
      tag: null,
      layout: { name: 'Qwerty', author: 'Ana' },
      compiled,
      typed: compiled,
      layers: [{ name: 'Base', heat: { 0: 1 }, share: 0.9 }],
      layerTotal: 1,
      summary: [],
      lacks: [],
      unsaved: false,
      combos: true,
    },
  ],
  heat: 'Usage',
  heatNote: null,
  settings: 'English',
};

const SITE = 'https://layerbench.example';
/** A static public page: free to print, which needs no account. */
const PUBLIC_URL = 'https://layerbench.github.io/layerbench/layouts/qwerty/';
const publicOffer: ShareOffer = {
  path: '/analyze?layout=qwerty&share=1',
  link: `${SITE}/analyze?layout=qwerty&share=1`,
  decision: { kind: 'public', url: PUBLIC_URL },
};
/** The shares Share makes: a layer other than the first (a regular link) and an edited layout (a stored one). */
let layerOffer: ShareOffer;
let editedOffer: ShareOffer;
const SHORT = `${location.origin}/?share=Ab3dE9`;

const frozen = (offer: ShareOffer): Promise<FrozenLink> => Promise.resolve({ offer });
const open = async (link: Promise<FrozenLink> | undefined) =>
  render(<ShareImagePanel image={base} link={await link} onClose={() => {}} />);
/** The text of the card in the preview. */
async function previewSvg(): Promise<string> {
  const img = await screen.findByRole('img', { name: /Preview of the image/ });
  const src = img.getAttribute('src') ?? '';
  return decodeURIComponent(src.slice(src.indexOf(',') + 1));
}
const lastLink = () => vi.mocked(card.composeCard).mock.calls.at(-1)?.[0].link;
const created = (id: string) =>
  new Response(JSON.stringify({ id }), {
    status: 201,
    headers: { 'Content-Type': 'application/json' },
  });
let fetcher: MockInstance<typeof fetch>;
const requests = () => fetcher.mock.calls.filter(([url]) => String(url).includes('/api/share'));
/** Consent is explicit: tick it, then press the button, as a person would. */
async function createShort(user: ReturnType<typeof userEvent.setup>) {
  render(<ShortLinkControl target={editedOffer.path} />);
  await user.click(await screen.findByRole('checkbox', { name: /agree to publish/i }));
  await user.click(screen.getByRole('button', { name: 'Create short link' }));
}

beforeEach(async () => {
  vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
  vi.mocked(card.composeCard).mockClear();
  sharePublication.reset();
  auth.useGitHubSession.setState({ status: 'signed-in' });
  vi.spyOn(auth, 'sharingSession').mockResolvedValue({
    kind: 'ready',
    session: 'sealed',
    accountId: 1,
  });
  fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => created('Ab3dE9'));
  layerOffer = await captureShareOffer(
    { route: 'analyze', a: { ref: 'romak', layer: 1 } },
    null,
    SITE,
    '/',
  );
  const { blob } = await encodeInlineSnapshot(qwerty);
  editedOffer = await captureShareOffer(
    { route: 'analyze', a: { ref: `inline:${blob}`, layer: 0 } },
    null,
    SITE,
    '/',
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  auth.useGitHubSession.setState({ status: 'unknown' });
});

describe('the link on an exported image', () => {
  it('prints no address and publishes nothing when the preview opens', async () => {
    await open(frozen(editedOffer));
    const svg = await previewSvg();
    expect(svg).not.toContain('layerbench.example');
    expect(requests()).toHaveLength(0);
    expect(lastLink()).toBeNull();
  });

  it('publishes only with consent and a press, then prints the whole address preview and PNG share', async () => {
    const user = userEvent.setup();
    await open(frozen(editedOffer));
    render(<ShortLinkControl target={editedOffer.path} />);
    const press = await screen.findByRole('button', { name: 'Create short link' });
    // The consent is the Share dialog's own: nothing is sent before it is given.
    expect(press).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: /agree to publish/i }));
    await user.click(press);
    await user.click(await screen.findByLabelText('Include link'));
    await waitFor(() => expect(lastLink()).toBe(SHORT));
    expect(requests()).toHaveLength(1);
    expect(await previewSvg()).toContain(SHORT);
    expect(screen.getByRole('checkbox', { name: 'Include link' })).toBeChecked();
    // The PNG offered is the one of the card that shows the link.
    await waitFor(() => {
      const rendered = vi.mocked(card.renderPng).mock.calls.at(-1)?.[0];
      expect(rendered?.svg).toContain(SHORT);
    });
  });

  it('directs publication to Link and offers no second consent control', async () => {
    await open(frozen(editedOffer));
    expect(await screen.findByText(/create a short link on the Link tab/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create short link' })).toBeNull();
  });

  it('reuses the short link Share made for the exact target, with no second request', async () => {
    await sharePublication.publish(editedOffer.path);
    expect(requests()).toHaveLength(1);
    const user = userEvent.setup();
    await open(frozen(editedOffer));
    const box = await screen.findByRole('checkbox', { name: 'Include link' });
    expect(screen.queryByRole('button', { name: 'Create short link' })).toBeNull();
    // Printed only when chosen.
    expect(await previewSvg()).not.toContain(SHORT);
    await user.click(box);
    await waitFor(async () => expect(await previewSvg()).toContain(SHORT));
    expect(requests()).toHaveLength(1);
  });

  it('leaves the short link it made for Share to show, with no second request', async () => {
    const user = userEvent.setup();
    await open(frozen(editedOffer));
    await createShort(user);
    await user.click(await screen.findByLabelText('Include link'));
    await waitFor(() => expect(lastLink()).toBe(SHORT));

    expect(await screen.findByLabelText('Short link to copy')).toHaveValue(SHORT);
    expect(requests()).toHaveLength(1);
  });

  it('prints a static public address with no sign-in or publication', async () => {
    auth.useGitHubSession.setState({ status: 'signed-out' });
    await open(frozen(publicOffer));
    await userEvent.click(await screen.findByRole('checkbox', { name: /Include link/ }));
    await waitFor(async () => expect(await previewSvg()).toContain(PUBLIC_URL));
    expect(requests()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /Sign in/ })).toBeNull();
  });

  it('prefers the public address to a short link already made for the same view', async () => {
    await sharePublication.publish(publicOffer.path);
    await open(frozen(publicOffer));
    await userEvent.click(await screen.findByRole('checkbox', { name: /Include link/ }));
    await waitFor(() => expect(lastLink()).toBe(PUBLIC_URL));
  });

  it('falls back to the regular link where no public page is ready, signed out, publishing nothing', async () => {
    auth.useGitHubSession.setState({ status: 'signed-out' });
    await open(frozen(layerOffer));
    await userEvent.click(await screen.findByRole('checkbox', { name: /Include link/ }));
    await waitFor(() => expect(lastLink()).toBe(layerOffer.link));
    expect(layerOffer.link).toContain('layer=1');
    // The card is SVG text, where an ampersand is written out.
    expect(await previewSvg()).toContain(layerOffer.link.replaceAll('&', '&amp;'));
    expect(requests()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Create short link' })).toBeNull();
  });

  it('asks a signed-out user to sign in, and still exports without a link', async () => {
    auth.useGitHubSession.setState({ status: 'signed-out' });
    await open(frozen(editedOffer));
    render(<ShortLinkControl target={editedOffer.path} />);
    expect(await screen.findByRole('button', { name: 'Sign in with GitHub' })).toBeInTheDocument();
    expect(await previewSvg()).not.toContain('layerbench.example');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download PNG' })).toBeEnabled());
    expect(requests()).toHaveLength(0);
  });

  it('says why a view with no link cannot have one (a custom corpus), and exports without', async () => {
    await open(
      freezeLink(async () => {
        throw new Error('A custom text cannot be shared.');
      }),
    );
    expect(await screen.findByText(/A custom text cannot be shared\./)).toBeInTheDocument();
    expect(screen.getByText(/exported without a link/)).toBeInTheDocument();
    expect(await previewSvg()).not.toContain('layerbench.example');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download PNG' })).toBeEnabled());
  });

  it('says the view changed where its link was not for the layouts shown, and exports without', async () => {
    await open(freezeLink(async () => null));
    expect(await screen.findByText(/view changed while the image was prepared/)).toBeVisible();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download PNG' })).toBeEnabled());
  });

  it('says a link could not be made and keeps the image without one', async () => {
    fetcher.mockImplementation(
      async () => new Response('{}', { status: 429, headers: { 'X-Quota': 'account' } }),
    );
    const user = userEvent.setup();
    await open(frozen(editedOffer));
    await createShort(user);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(await previewSvg()).not.toContain('layerbench.example');
    expect(lastLink()).toBeNull();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download PNG' })).toBeEnabled());
  });

  it('says short links are unavailable when sharing is off, and the image still exports', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'false');
    await open(frozen(editedOffer));
    render(<ShortLinkControl target={editedOffer.path} />);
    expect(await screen.findByText(/Short links are unavailable/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download PNG' })).toBeEnabled());
  });

  it('asks for nothing again for a cosmetic choice such as the credit or the printed link', async () => {
    const make = vi.fn(async () => layerOffer);
    const link = freezeLink(make);
    const user = userEvent.setup();
    await open(link);
    await user.click(await screen.findByRole('checkbox', { name: /Include link/ }));
    await waitFor(() => expect(lastLink()).toBe(layerOffer.link));
    await user.click(screen.getByRole('checkbox', { name: /Include link/ }));
    await waitFor(() => expect(lastLink()).toBeNull());
    expect(make).toHaveBeenCalledTimes(1);
    expect(requests()).toHaveLength(0);
  });

  it('has no link controls without a link', async () => {
    await open(undefined);
    await previewSvg();
    expect(screen.queryByText('Link on the image')).toBeNull();
  });
});

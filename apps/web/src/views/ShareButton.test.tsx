import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as auth from '../auth/github-session.js';
import { MAX_STORED_TARGET_CHARS } from '../contract/share-contract.js';
import { createSharePublication, sharePublication } from '../sharing/publication.js';
import { ShortLinkControl } from '../sharing/ShortLinkControl.js';
import type { ShareOffer } from '../url/share-offer.js';
import { ShareButton as SharePress } from './ShareButton.js';

beforeEach(() => sharePublication.reset());

/** The offer of a long link: its target is the same address, relative to the site. */
const longLink = (link: string): ShareOffer => {
  const { pathname, search, hash } = new URL(link);
  return {
    path: `${pathname}${search}${hash}`,
    link,
    decision: { kind: 'long', reason: 'custom' },
  };
};

/** Consent is explicit: tick it, as a person would, then press the publish button. */
async function publish(user: ReturnType<typeof userEvent.setup>, name: string) {
  const box = screen.getByRole('checkbox', { name: /agree to publish/i });
  if (!(box as HTMLInputElement).checked) await user.click(box);
  await user.click(screen.getByRole('button', { name }));
}

/** The stored-link flow, fed plain long links. */
function ShareButton({ createTarget }: { createTarget: () => Promise<string | null> }) {
  return (
    <SharePress
      createTarget={async () => {
        const link = await createTarget();
        return link === null ? null : longLink(link);
      }}
    />
  );
}

describe('short-link dialog', () => {
  it('does not publish on opening and offers the regular link', async () => {
    const createTarget = vi
      .fn()
      .mockResolvedValue('https://example.com/analyze?layout=qwerty&share=1');
    const fetcher = vi.spyOn(globalThis, 'fetch');
    render(<ShareButton createTarget={createTarget} />);
    await userEvent.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByLabelText('Regular link');
    expect(screen.getByLabelText('Regular link')).toHaveValue(
      'https://example.com/analyze?layout=qwerty&share=1',
    );
    expect(fetcher.mock.calls.some(([url]) => String(url).includes('/api/share'))).toBe(false);
    fetcher.mockRestore();
  });

  it('publishes only after explicit confirmation', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    auth.useGitHubSession.setState({ status: 'signed-in' });
    const session = vi
      .spyOn(auth, 'sharingSession')
      .mockResolvedValue({ kind: 'ready', session: 'sealed', accountId: 1 });
    const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 'xPt0aO' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const createTarget = vi
      .fn()
      .mockResolvedValue(`${location.origin}/analyze?layout=qwerty&share=1`);
    render(<ShareButton createTarget={createTarget} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByLabelText('Regular link');
    expect(fetcher).not.toHaveBeenCalled();
    await publish(user, 'Create short link');
    expect(await screen.findByLabelText('Short link to copy')).toHaveValue(
      `${location.origin}/?share=xPt0aO`,
    );
    expect(fetcher).toHaveBeenCalledOnce();
    fetcher.mockRestore();
    session.mockRestore();
    auth.useGitHubSession.setState({ status: 'unknown' });
    vi.unstubAllEnvs();
  });

  it('refuses a target over the stored limit before it asks the service for anything', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    auth.useGitHubSession.setState({ status: 'signed-in' });
    const session = vi
      .spyOn(auth, 'sharingSession')
      .mockResolvedValue({ kind: 'ready', session: 'sealed', accountId: 1 });
    const fetcher = vi.spyOn(globalThis, 'fetch');
    const head = `${location.origin}/analyze?layout=qwerty&share=1#layout=`;
    const over = `${head}${'A'.repeat(MAX_STORED_TARGET_CHARS - (head.length - location.origin.length) + 1)}`;
    expect(over.length - location.origin.length).toBe(MAX_STORED_TARGET_CHARS + 1);
    render(<ShareButton createTarget={async () => over} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByLabelText('Regular link');
    expect(screen.queryByRole('checkbox', { name: /agree to publish/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Create short link' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeEnabled();
    expect(screen.getByText(/too large for a short link/i)).toBeVisible();
    expect(fetcher).not.toHaveBeenCalled();
    expect(session).not.toHaveBeenCalled();
    fetcher.mockRestore();
    session.mockRestore();
    auth.useGitHubSession.setState({ status: 'unknown' });
    vi.unstubAllEnvs();
  });

  it('selects the regular link if clipboard copying fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    render(
      <ShareButton createTarget={async () => `${location.origin}/analyze?layout=qwerty&share=1`} />,
    );
    await user.click(screen.getByRole('button', { name: 'Share' }));
    const input = (await screen.findByLabelText('Regular link')) as HTMLInputElement;
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(input).toHaveFocus();
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(input.value.length);
  });

  it('reports an unconfigured sign-in service without offering publication', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    auth.useGitHubSession.setState({ status: 'unavailable' });
    render(
      <ShareButton createTarget={async () => `${location.origin}/analyze?layout=qwerty&share=1`} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(screen.getByText('Short links are unavailable on this site.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create short link' })).not.toBeInTheDocument();
    auth.useGitHubSession.setState({ status: 'unknown' });
    vi.unstubAllEnvs();
  });

  it('retains an ambiguous request through a blocked retry and reopening', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    auth.useGitHubSession.setState({ status: 'signed-in' });
    const session = vi
      .spyOn(auth, 'sharingSession')
      .mockResolvedValue({ kind: 'ready', session: 'sealed', accountId: 1 });
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'blocked' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'xPt0aO' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    render(
      <ShareButton createTarget={async () => `${location.origin}/analyze?layout=qwerty&share=1`} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByLabelText('Regular link');
    await publish(user, 'Create short link');
    await screen.findByRole('alert');
    await publish(user, 'Retry');
    expect(await screen.findByRole('alert')).toHaveTextContent(/capacity/i);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByLabelText('Regular link');
    await publish(user, 'Retry');
    await screen.findByLabelText('Short link to copy');
    const first = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body));
    const second = JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body));
    const third = JSON.parse(String(fetcher.mock.calls[2]?.[1]?.body));
    expect(second.idempotencyKey).toBe(first.idempotencyKey);
    expect(second.target).toBe(first.target);
    expect(third.idempotencyKey).toBe(first.idempotencyKey);
    expect(third.target).toBe(first.target);
    fetcher.mockRestore();
    session.mockRestore();
    auth.useGitHubSession.setState({ status: 'unknown' });
    vi.unstubAllEnvs();
  });

  it('retains the retry after leaving and returning to the view', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    auth.useGitHubSession.setState({ status: 'signed-in' });
    const session = vi
      .spyOn(auth, 'sharingSession')
      .mockResolvedValue({ kind: 'ready', session: 'sealed', accountId: 1 });
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'xPt0aO' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    const createTarget = async () => `${location.origin}/analyze?layout=qwerty&share=1`;
    const user = userEvent.setup();
    const view = render(<ShareButton createTarget={createTarget} />);
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByLabelText('Regular link');
    await publish(user, 'Create short link');
    await screen.findByRole('alert');
    view.unmount();
    render(<ShareButton createTarget={createTarget} />);
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByLabelText('Regular link');
    await publish(user, 'Retry');
    await screen.findByLabelText('Short link to copy');
    const first = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body));
    const second = JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body));
    expect(second).toEqual(first);
    fetcher.mockRestore();
    session.mockRestore();
    auth.useGitHubSession.setState({ status: 'unknown' });
    vi.unstubAllEnvs();
  });

  it('warns about an expired retry before publishing a changed view', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    auth.useGitHubSession.setState({ status: 'signed-in' });
    const session = vi
      .spyOn(auth, 'sharingSession')
      .mockResolvedValue({ kind: 'ready', session: 'sealed', accountId: 1 });
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'xPt0aO' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    let layout = 'qwerty';
    const createTarget = async () => `${location.origin}/analyze?layout=${layout}&share=1`;
    const user = userEvent.setup();
    render(<ShareButton createTarget={createTarget} />);
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByLabelText('Regular link');
    await publish(user, 'Create short link');
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    layout = 'colemak';
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 49 * 60 * 60 * 1000);
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByLabelText('Regular link');
    await publish(user, 'Retry');
    expect(await screen.findByRole('alert')).toHaveTextContent(/retry expired/i);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await publish(user, 'Create short link');
    await screen.findByLabelText('Short link to copy');
    expect(fetcher).toHaveBeenCalledTimes(2);
    clock.mockRestore();
    fetcher.mockRestore();
    session.mockRestore();
    auth.useGitHubSession.setState({ status: 'unknown' });
    vi.unstubAllEnvs();
  });

  it('allows explicitly abandoning an uncertain retry to share a changed view', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    auth.useGitHubSession.setState({ status: 'signed-in' });
    const session = vi
      .spyOn(auth, 'sharingSession')
      .mockResolvedValue({ kind: 'ready', session: 'sealed', accountId: 1 });
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'xPt0aO' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    let layout = 'qwerty';
    const createTarget = async () => `${location.origin}/analyze?layout=${layout}&share=1`;
    const user = userEvent.setup();
    render(<ShareButton createTarget={createTarget} />);
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByLabelText('Regular link');
    await publish(user, 'Create short link');
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    layout = 'colemak';
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByLabelText('Regular link');
    await publish(user, 'Retry');
    expect(await screen.findByRole('alert')).toHaveTextContent(/may have succeeded/i);
    await user.click(screen.getByRole('button', { name: 'Abandon previous retry' }));
    expect(fetcher).toHaveBeenCalledTimes(1);
    await publish(user, 'Create short link');
    await screen.findByLabelText('Short link to copy');
    expect(fetcher).toHaveBeenCalledTimes(2);
    fetcher.mockRestore();
    session.mockRestore();
    auth.useGitHubSession.setState({ status: 'unknown' });
    vi.unstubAllEnvs();
  });

  it('abandons the attempt a conflict found after sign-in names, in one click', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    auth.useGitHubSession.setState({ status: 'signed-in' });
    sessionStorage.clear();
    let release!: (value: Awaited<ReturnType<typeof auth.sharingSession>>) => void;
    const session = vi.spyOn(auth, 'sharingSession').mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 'xPt0aO' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const createTarget = async () => `${location.origin}/analyze?layout=qwerty&share=1`;
    const user = userEvent.setup();
    render(<ShareButton createTarget={createTarget} />);
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByLabelText('Regular link');
    await publish(user, 'Create short link');
    // Another view saves its own attempt while this one waits on sign-in.
    const other = `${Date.now()}.${crypto.randomUUID()}`;
    sessionStorage.setItem(
      'layerbench.snapshot.pending',
      JSON.stringify({ target: '/analyze?layout=other&share=1', key: other, accountId: 1 }),
    );
    release({ kind: 'ready', session: 'sealed', accountId: 1 });
    await user.click(await screen.findByRole('button', { name: 'Abandon previous retry' }));
    expect(sessionStorage.getItem('layerbench.snapshot.pending')).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
    session.mockResolvedValue({ kind: 'ready', session: 'sealed', accountId: 1 });
    await publish(user, 'Create short link');
    await screen.findByLabelText('Short link to copy');
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).idempotencyKey).not.toBe(other);
    fetcher.mockRestore();
    session.mockRestore();
    auth.useGitHubSession.setState({ status: 'unknown' });
    vi.unstubAllEnvs();
  });

  it('does not replay a pending request under a different account', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    auth.useGitHubSession.setState({ status: 'signed-in' });
    const session = vi
      .spyOn(auth, 'sharingSession')
      .mockResolvedValueOnce({ kind: 'ready', session: 'alice-session', accountId: 1 })
      .mockResolvedValueOnce({ kind: 'ready', session: 'bob-session', accountId: 2 })
      .mockResolvedValueOnce({ kind: 'ready', session: 'renewed', accountId: 1 });
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'xPt0aO' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    const user = userEvent.setup();
    render(
      <ShareButton createTarget={async () => `${location.origin}/analyze?layout=qwerty&share=1`} />,
    );
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByLabelText('Regular link');
    await publish(user, 'Create short link');
    await screen.findByRole('alert');
    await publish(user, 'Retry');
    expect(await screen.findByRole('alert')).toHaveTextContent(/account/i);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await publish(user, 'Retry');
    await screen.findByLabelText('Short link to copy');
    const first = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body));
    const second = JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body));
    expect(second.idempotencyKey).toBe(first.idempotencyKey);
    session.mockRestore();
    fetcher.mockRestore();
    auth.useGitHubSession.setState({ status: 'unknown' });
    vi.unstubAllEnvs();
  });

  it('does not clear a newer pending attempt when an older request finishes', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    auth.useGitHubSession.setState({ status: 'signed-in' });
    const session = vi
      .spyOn(auth, 'sharingSession')
      .mockResolvedValue({ kind: 'ready', session: 'sealed', accountId: 1 });
    let finishFirst!: (response: Response) => void;
    const firstResponse = new Promise<Response>((resolve) => {
      finishFirst = resolve;
    });
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockReturnValueOnce(firstResponse)
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'xPt0aO' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    const user = userEvent.setup();
    const target = (name: string) => async () =>
      `${location.origin}/analyze?layout=${name}&share=1`;
    const first = render(<ShareButton createTarget={target('qwerty')} />);
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByLabelText('Regular link');
    await publish(user, 'Create short link');
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    first.unmount();
    render(<ShareButton createTarget={target('colemak')} />);
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByLabelText('Regular link');
    await publish(user, 'Retry');
    await user.click(await screen.findByRole('button', { name: 'Abandon previous retry' }));
    await publish(user, 'Create short link');
    await screen.findByRole('alert');
    finishFirst(
      new Response(JSON.stringify({ id: 'AbCd12' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    await publish(user, 'Retry');
    await screen.findByLabelText('Short link to copy');
    const second = JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body));
    const third = JSON.parse(String(fetcher.mock.calls[2]?.[1]?.body));
    expect(third.idempotencyKey).toBe(second.idempotencyKey);
    session.mockRestore();
    fetcher.mockRestore();
    auth.useGitHubSession.setState({ status: 'unknown' });
    vi.unstubAllEnvs();
  });

  it('shows the link of a request still on its way when the view is reopened, with no second request', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    auth.useGitHubSession.setState({ status: 'signed-in' });
    const session = vi
      .spyOn(auth, 'sharingSession')
      .mockResolvedValue({ kind: 'ready', session: 'sealed', accountId: 1 });
    let finishFirst!: (value: Response) => void;
    const firstResponse = new Promise<Response>((resolve) => {
      finishFirst = resolve;
    });
    const fetcher = vi.spyOn(globalThis, 'fetch').mockReturnValueOnce(firstResponse);
    const target = async () => `${location.origin}/analyze?layout=qwerty&share=1`;
    const user = userEvent.setup();
    const first = render(<ShareButton createTarget={target} />);
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByLabelText('Regular link');
    await publish(user, 'Create short link');
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    first.unmount();
    render(<ShareButton createTarget={target} />);
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByLabelText('Regular link');
    expect(screen.getByRole('button', { name: 'Creating…' })).toBeDisabled();
    finishFirst(
      new Response(JSON.stringify({ id: 'xPt0aO' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    expect(await screen.findByLabelText('Short link to copy')).toHaveValue(
      `${location.origin}/?share=xPt0aO`,
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem('layerbench.snapshot.pending')).toBeNull();
    fetcher.mockRestore();
    session.mockRestore();
    auth.useGitHubSession.setState({ status: 'unknown' });
    vi.unstubAllEnvs();
  });

  it('reports a temporary session outage without asking the user to sign in again', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    auth.useGitHubSession.setState({ status: 'signed-in' });
    const session = vi.spyOn(auth, 'sharingSession').mockResolvedValue({ kind: 'unavailable' });
    const fetcher = vi.spyOn(globalThis, 'fetch');
    render(
      <ShareButton createTarget={async () => `${location.origin}/analyze?layout=qwerty&share=1`} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByLabelText('Regular link');
    await publish(user, 'Create short link');
    expect(await screen.findByRole('alert')).toHaveTextContent(/temporarily unavailable/i);
    expect(screen.queryByRole('button', { name: 'Sign in with GitHub' })).not.toBeInTheDocument();
    expect(fetcher).not.toHaveBeenCalled();
    fetcher.mockRestore();
    session.mockRestore();
    auth.useGitHubSession.setState({ status: 'unknown' });
    vi.unstubAllEnvs();
  });
});

describe('a pending retry', () => {
  it('shows Retry on the first render after a reload, not a fresh Create', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    auth.useGitHubSession.setState({ status: 'signed-in' });
    const target = '/analyze?layout=qwerty&share=1';
    sessionStorage.setItem(
      'layerbench.snapshot.pending',
      JSON.stringify({ target, key: `${Date.now()}.${crypto.randomUUID()}`, accountId: 1 }),
    );
    // A page that starts over builds its service over what the storage kept.
    render(<ShortLinkControl target={target} publication={createSharePublication()} />);
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create short link' })).not.toBeInTheDocument();
    sessionStorage.clear();
    auth.useGitHubSession.setState({ status: 'unknown' });
    vi.unstubAllEnvs();
  });

  it('is dropped when its target is not a valid share', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    auth.useGitHubSession.setState({ status: 'signed-in' });
    sessionStorage.setItem(
      'layerbench.snapshot.pending',
      JSON.stringify({
        target: '/library?layout=qwerty&share=1',
        key: `${Date.now()}.${crypto.randomUUID()}`,
        accountId: 1,
      }),
    );
    const user = userEvent.setup();
    render(
      <ShareButton createTarget={async () => `${location.origin}/analyze?layout=qwerty&share=1`} />,
    );
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByLabelText('Regular link');
    expect(screen.getByRole('button', { name: 'Create short link' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    sessionStorage.clear();
    auth.useGitHubSession.setState({ status: 'unknown' });
    vi.unstubAllEnvs();
  });
});

describe('the dialog copy', () => {
  it('links to the guide instead of explaining link types', async () => {
    const user = userEvent.setup();
    render(
      <ShareButton createTarget={async () => `${location.origin}/analyze?layout=qwerty&share=1`} />,
    );
    await user.click(screen.getByRole('button', { name: 'Share' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.querySelector('a')?.hash).toBe('#sharing-a-link');
    expect(dialog).not.toHaveTextContent(/setting|corpus|rule|analysis/i);
  });
});

describe('one Share button', () => {
  const publicTarget: ShareOffer = {
    path: '/analyze?layout=qwerty&share=1',
    link: 'https://example.com/analyze?layout=qwerty&share=1',
    decision: { kind: 'public', url: 'https://layerbench.github.io/layout/qwerty/' },
  };

  it('waits for Copy link on a public view without sign-in or request', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    const fetcher = vi.spyOn(globalThis, 'fetch');
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: write },
      configurable: true,
    });
    render(<SharePress createTarget={async () => publicTarget} />);
    await user.click(screen.getByRole('button', { name: 'Share' }));
    expect(write).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: 'Copy link' }));
    await vi.waitFor(() =>
      expect(write).toHaveBeenCalledWith('https://layerbench.github.io/layout/qwerty/'),
    );
    expect(screen.queryByLabelText('Regular link')).not.toBeInTheDocument();
    expect(fetcher).not.toHaveBeenCalled();
    fetcher.mockRestore();
  });

  it('shows the public link to copy by hand when the clipboard fails', async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    render(<SharePress createTarget={async () => publicTarget} />);
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await user.click(await screen.findByRole('button', { name: 'Copy link' }));
    const field = screen.getByLabelText<HTMLInputElement>('Public link');
    expect(field.selectionEnd).toBe(field.value.length);
    expect(field).toHaveValue('https://layerbench.github.io/layout/qwerty/');
  });

  it('offers the regular link without sign-in when the page is not published', async () => {
    auth.useGitHubSession.setState({ status: 'signed-out' });
    const user = userEvent.setup();
    render(
      <SharePress
        createTarget={async () => ({
          ...publicTarget,
          decision: { kind: 'long', reason: 'unpublished' },
        })}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Share' }));
    expect(await screen.findByLabelText('Regular link')).toHaveValue(publicTarget.link);
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeEnabled();
  });

  it('does not publish when signing in or switching tabs', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    auth.useGitHubSession.setState({ status: 'signed-out' });
    const user = userEvent.setup();
    const signIn = vi.spyOn(auth, 'signIn').mockResolvedValue(undefined);
    const fetcher = vi.spyOn(globalThis, 'fetch');
    try {
      render(<ShareButton createTarget={async () => publicTarget.link} />);
      await user.click(screen.getByRole('button', { name: 'Share' }));
      await user.click(await screen.findByRole('button', { name: 'Sign in with GitHub' }));
      expect(signIn).toHaveBeenCalledOnce();
      await user.click(screen.getByRole('tab', { name: 'Image' }));
      await user.click(screen.getByRole('tab', { name: 'Link' }));
      expect(fetcher).not.toHaveBeenCalled();
    } finally {
      fetcher.mockRestore();
      signIn.mockRestore();
      auth.useGitHubSession.setState({ status: 'unknown' });
      vi.unstubAllEnvs();
    }
  });

  it('never creates a stored link before consent is given', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    auth.useGitHubSession.setState({ status: 'signed-in' });
    const user = userEvent.setup();
    render(<ShareButton createTarget={async () => publicTarget.link} />);
    await user.click(screen.getByRole('button', { name: 'Share' }));
    const create = await screen.findByRole('button', { name: 'Create short link' });
    expect(create).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: /agree to publish/i }));
    expect(create).toBeEnabled();
  });
});

describe('the one service behind the dialog', () => {
  const created = () =>
    new Response(JSON.stringify({ id: 'xPt0aO' }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    });

  it('shows a link already made for this exact target, with no request', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    auth.useGitHubSession.setState({ status: 'signed-in' });
    const session = vi
      .spyOn(auth, 'sharingSession')
      .mockResolvedValue({ kind: 'ready', session: 'sealed', accountId: 1 });
    const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(created());
    expect((await sharePublication.publish('/analyze?layout=qwerty&share=1')).ok).toBe(true);
    fetcher.mockClear();

    render(
      <ShareButton createTarget={async () => `${location.origin}/analyze?layout=qwerty&share=1`} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Share' }));

    expect(await screen.findByLabelText('Short link to copy')).toHaveValue(
      `${location.origin}/?share=xPt0aO`,
    );
    expect(screen.queryByRole('button', { name: 'Create short link' })).not.toBeInTheDocument();
    expect(fetcher).not.toHaveBeenCalled();
    fetcher.mockRestore();
    session.mockRestore();
    auth.useGitHubSession.setState({ status: 'unknown' });
    vi.unstubAllEnvs();
  });

  it('publishes the very target its dialog shows, whatever the view became since', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    auth.useGitHubSession.setState({ status: 'signed-in' });
    const session = vi
      .spyOn(auth, 'sharingSession')
      .mockResolvedValue({ kind: 'ready', session: 'sealed', accountId: 1 });
    const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(created());
    let layout = 'qwerty';
    const user = userEvent.setup();
    render(
      <ShareButton
        createTarget={async () => `${location.origin}/analyze?layout=${layout}&share=1`}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByLabelText('Regular link');
    layout = 'colemak';

    await publish(user, 'Create short link');

    await screen.findByLabelText('Short link to copy');
    const sent = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body));
    expect(sent.target).toBe('/analyze?layout=qwerty&share=1');
    fetcher.mockRestore();
    session.mockRestore();
    auth.useGitHubSession.setState({ status: 'unknown' });
    vi.unstubAllEnvs();
  });
});

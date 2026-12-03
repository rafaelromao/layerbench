import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import * as auth from '../auth/github-session.js';
import { SnapshotShareButton } from './SnapshotShareButton.js';

describe('short-link dialog', () => {
  it('does not publish on opening and offers the regular portable link', async () => {
    const createTarget = vi
      .fn()
      .mockResolvedValue('https://example.com/analyze?corpus=pt-br-general&layout=qwerty&share=1');
    const fetcher = vi.spyOn(globalThis, 'fetch');
    render(<SnapshotShareButton createTarget={createTarget} />);
    await userEvent.click(screen.getByRole('button', { name: 'Short link' }));
    expect(await screen.findByText(/anyone with the link/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Regular link')).toHaveValue(
      'https://example.com/analyze?corpus=pt-br-general&layout=qwerty&share=1',
    );
    expect(fetcher.mock.calls.some(([url]) => String(url).includes('/api/share'))).toBe(false);
    fetcher.mockRestore();
  });

  it('publishes only after explicit confirmation', async () => {
    vi.stubEnv('VITE_SNAPSHOT_SHARING_ENABLED', 'true');
    auth.useGitHubSession.setState({ status: 'signed-in' });
    const session = vi.spyOn(auth, 'sharingSession').mockResolvedValue('sealed');
    const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 'xPt0aO' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const createTarget = vi
      .fn()
      .mockResolvedValue(`${location.origin}/analyze?corpus=pt-br-general&layout=qwerty&share=1`);
    render(<SnapshotShareButton createTarget={createTarget} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Short link' }));
    await screen.findByLabelText('Regular link');
    expect(fetcher).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Create short link' }));
    expect(await screen.findByLabelText('Short link to copy')).toHaveValue(
      `${location.origin}/?share=xPt0aO`,
    );
    expect(fetcher).toHaveBeenCalledOnce();
    fetcher.mockRestore();
    session.mockRestore();
    auth.useGitHubSession.setState({ status: 'unknown' });
    vi.unstubAllEnvs();
  });

  it('selects the regular link if clipboard copying fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    render(
      <SnapshotShareButton
        createTarget={async () =>
          `${location.origin}/analyze?corpus=pt-br-general&layout=qwerty&share=1`
        }
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Short link' }));
    const input = (await screen.findByLabelText('Regular link')) as HTMLInputElement;
    await user.click(screen.getByRole('button', { name: 'Copy regular link' }));
    expect(input).toHaveFocus();
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(input.value.length);
  });
});

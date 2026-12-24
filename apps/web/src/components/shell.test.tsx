import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { useGitHubSession } from '../auth/github-session.js';
import { useSelection } from '../state/selection.js';
import { toast, useToasts } from '../state/toasts.js';
import { IndexedDbAdapter } from '../storage/indexeddb.js';
import { LIBRARY, openSettings, rankingSays, renderRoute, testClient } from '../test/render.js';

let counter = 0;

function freshStorage(): IndexedDbAdapter {
  return new IndexedDbAdapter(`layerbench-shell-${++counter}`);
}

afterEach(() => {
  useGitHubSession.setState({ status: 'unknown', login: null });
});

describe('where the site opens', () => {
  it('opens on the Library, and so does the title', async () => {
    const user = userEvent.setup();
    const { currentPath } = renderRoute('/', { storage: freshStorage() });
    expect(await screen.findByRole('heading', { name: 'Layouts' })).toBeInTheDocument();
    expect(currentPath()).toBe('/library');

    await user.click(screen.getAllByRole('link', { name: 'Compare' })[0]);
    await waitFor(() => expect(currentPath()).toBe('/compare'));
    await user.click(screen.getByRole('link', { name: 'LayerBench' }));
    await waitFor(() => expect(currentPath()).toBe('/library'));
  });

  it('keeps the corpus, the rules and the features chosen in one view in the next', async () => {
    const user = userEvent.setup();
    const { currentPath, currentSearch } = renderRoute(LIBRARY, { storage: freshStorage() });
    await user.click(await screen.findByRole('button', { name: 'Rank and filter' }));
    const corpus = await screen.findByRole('combobox', { name: 'Corpus' });
    await waitFor(() => expect(within(corpus).getAllByRole('option').length).toBeGreaterThan(1));
    await user.selectOptions(corpus, 'pt-br-general');
    await waitFor(() => expect(currentSearch()).toContain('corpus=pt-br-general'));

    const nav = screen.getByRole('navigation', { name: 'Main' });
    await user.click(within(nav).getByRole('link', { name: 'Analyze' }));
    await waitFor(() => expect(currentPath()).toBe('/analyze'));
    expect(currentSearch()).toContain('corpus=pt-br-general');
    expect(currentSearch()).toContain('sample=1000');
    const analyzeSettings = await openSettings();
    await waitFor(() =>
      expect(within(analyzeSettings).getByRole('combobox', { name: 'Corpus' })).toHaveValue(
        'pt-br-general',
      ),
    );

    // A feature switched off here is off in Compare too.
    await user.click(
      within(within(analyzeSettings).getByRole('group', { name: 'Analyze with' })).getByRole(
        'checkbox',
        { name: 'Repeat key' },
      ),
    );
    await waitFor(() => expect(currentSearch()).toContain('off=repeat'));
    await user.click(within(nav).getByRole('link', { name: 'Compare' }));
    await waitFor(() => expect(currentPath()).toBe('/compare'));
    expect(currentSearch()).toContain('corpus=pt-br-general');
    const compareSettings = await openSettings();
    expect(
      within(within(compareSettings).getByRole('group', { name: 'Compare with' })).getByRole(
        'checkbox',
        {
          name: 'Repeat key',
        },
      ),
    ).not.toBeChecked();

    // A view that does not analyze opens as it is, and leaving it keeps the choices.
    await user.click(within(nav).getByRole('link', { name: 'Rules' }));
    await waitFor(() => expect(currentPath()).toBe('/rules'));
    expect(currentSearch()).not.toContain('corpus=');
    await user.click(within(nav).getByRole('link', { name: 'Library' }));
    await waitFor(() => expect(currentPath()).toBe('/library'));
    expect(currentSearch()).toContain('corpus=pt-br-general');
    expect(currentSearch()).toContain('off=repeat');
  }, 60_000);

  it('ranks the Library by the rule set chosen in Rules, and opens Rules on the one in force', async () => {
    const user = userEvent.setup();
    const { currentPath, currentSearch } = renderRoute(LIBRARY, { storage: freshStorage() });
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    const go = async (view: string) => {
      await user.click(within(nav).getByRole('link', { name: view }));
      await waitFor(() => expect(currentPath()).toBe(`/${view.toLowerCase()}`));
    };
    /** The order the cards are in once all are scored, under the rules the page names. */
    const ranked = async (rules: string) => {
      await rankingSays(new RegExp(`^Lower is better for both\\. Ranked on .*, ${rules}`), 60_000);
      return screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    };
    const byDoc = await ranked('Layouts Doc');

    await go('Rules');
    expect(await screen.findByLabelText('Rule set')).toHaveValue('layouts_doc');
    await user.selectOptions(screen.getByLabelText('Rule set'), 'cyanophage');
    await waitFor(() => expect(currentSearch()).toContain('rules=cyanophage'));
    await go('Library');
    const byCyanophage = await ranked('cyanophage-like');
    expect(byCyanophage).not.toEqual(byDoc);
    // The other choices are kept.
    expect(currentSearch()).toContain('sample=1000');

    // Rules opens on the set in force, and choosing the first one again puts its order back.
    await go('Rules');
    expect(await screen.findByLabelText('Rule set')).toHaveValue('cyanophage');
    await user.selectOptions(screen.getByLabelText('Rule set'), 'layouts_doc');
    await waitFor(() => expect(currentSearch()).not.toContain('cyanophage'));
    await go('Library');
    expect(await ranked('Layouts Doc')).toEqual(byDoc);
  }, 180_000);

  it('ranks the Library on the text chosen in Corpus, and opens Corpus on the one in force', async () => {
    const user = userEvent.setup();
    const { currentPath, currentSearch } = renderRoute(`${LIBRARY}&rules=cyanophage`, {
      storage: freshStorage(),
    });
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    const go = async (view: string) => {
      await user.click(within(nav).getByRole('link', { name: view }));
      await waitFor(() => expect(currentPath()).toBe(`/${view.toLowerCase()}`));
    };
    await rankingSays(/^Lower is better for both\. Ranked on .* symbols of English/, 60_000);

    await go('Corpus');
    expect(await screen.findByRole('button', { name: /^English/ })).toHaveClass('menu-active');
    await user.click(screen.getByRole('button', { name: /^Português/ }));
    await waitFor(() => expect(currentSearch()).toContain('id=pt-br-general'));
    await go('Library');
    await rankingSays(
      /^Lower is better for both\. Ranked on .* symbols of Português .*cyanophage-like/,
      60_000,
    );
    // The other choices are kept.
    expect(currentSearch()).toContain('sample=1000');

    await go('Corpus');
    expect(await screen.findByRole('button', { name: /^Português/ })).toHaveClass('menu-active');
    await go('Analyze');
    expect(currentSearch()).toContain('corpus=pt-br-general');
    await go('Compare');
    expect(currentSearch()).toContain('corpus=pt-br-general');
  }, 180_000);

  it('keeps a text mixed in until another is chosen in Corpus, which is used alone', async () => {
    const user = userEvent.setup();
    const { currentPath, currentSearch } = renderRoute(
      '/library?sample=1000&corpus=en-general&corpus2=pt-br-general&mix=30',
      { storage: freshStorage() },
    );
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    const go = async (view: string) => {
      await user.click(within(nav).getByRole('link', { name: view }));
      await waitFor(() => expect(currentPath()).toBe(`/${view.toLowerCase()}`));
    };

    await go('Corpus');
    expect(currentSearch()).toContain('id=en-general');
    await go('Library');
    expect(currentSearch()).toContain('corpus2=pt-br-general');
    expect(currentSearch()).toContain('mix=30');

    await go('Corpus');
    await user.click(await screen.findByRole('button', { name: /^Deutsch/ }));
    await waitFor(() => expect(currentSearch()).toContain('id=de-general'));
    await go('Library');
    expect(currentSearch()).toContain('corpus=de-general');
    expect(currentSearch()).not.toContain('corpus2=');
    expect(currentSearch()).not.toContain('mix=');
  }, 60_000);

  it('puts no text in force on a visit straight to Corpus that names none', async () => {
    useSelection.setState({ search: null });
    const user = userEvent.setup();
    const { currentPath, currentSearch } = renderRoute('/corpus', { storage: freshStorage() });
    expect(await screen.findByRole('button', { name: /^English/ })).toHaveClass('menu-active');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Analyze' })).toHaveAttribute('href', '/analyze');

    // One a link names is in force, as in any view.
    await user.click(screen.getByRole('button', { name: /^Español/ }));
    await waitFor(() => expect(currentSearch()).toContain('id=es-general'));
    await user.click(within(nav).getByRole('link', { name: 'Analyze' }));
    await waitFor(() => expect(currentPath()).toBe('/analyze'));
    expect(currentSearch()).toContain('corpus=es-general');
  }, 60_000);
});

describe('while data loads', () => {
  it('shows a bar under the header until the engine has answered', async () => {
    const real = testClient();
    let release: () => void = () => {};
    const waiting = new Promise<void>((resolve) => {
      release = resolve;
    });
    // The corpus list arrives only when the test says so, as over a slow network.
    const client = new Proxy(real, {
      get(target, prop) {
        if (prop === 'listCorpora') return () => waiting.then(() => target.listCorpora());
        const member = Reflect.get(target, prop);
        return typeof member === 'function' ? member.bind(target) : member;
      },
    });
    renderRoute('/corpus', { client, storage: freshStorage() });

    expect(await screen.findByRole('progressbar', { name: 'Loading data' })).toBeInTheDocument();
    release();
    await waitFor(
      () => expect(screen.queryByRole('progressbar', { name: 'Loading data' })).toBeNull(),
      {
        timeout: 20_000,
      },
    );
  }, 30_000);
});

describe('the page frame', () => {
  it('links to the About page, which is published on its own rather than routed', async () => {
    renderRoute(LIBRARY, { storage: freshStorage() });
    await screen.findByRole('heading', { name: 'Layouts' });
    // One in the header at a desk, one in the phone's menu.
    const about = screen.getAllByRole('link', { name: 'About' });
    expect(about).toHaveLength(2);
    for (const link of about) {
      expect(link).toHaveAttribute('href', 'https://rafaelromao.github.io/layerbench/');
    }
  });

  it('draws each toast with what it says, until it is closed', async () => {
    const user = userEvent.setup();
    renderRoute('/guide', { storage: freshStorage() });
    await screen.findByRole('heading', { level: 1, name: 'Guide' });
    // Sticky, so that six seconds of a loaded runner cannot take them away before they are read:
    // that they leave on their own is `toasts.test.ts`'s, and the views wait with `toastShown`.
    act(() => {
      toast.info('Saved Colemak', { sticky: true });
      useToasts.getState().push('error', 'Save failed: offline', true);
    });
    const shown = (text: string) => screen.getByText(text).closest('[role="alert"]') as HTMLElement;
    const saved = shown('Saved Colemak');
    expect(saved).toBeVisible();
    expect(saved).toHaveClass('alert-info');
    expect(shown('Save failed: offline')).toBeVisible();
    expect(shown('Save failed: offline')).toHaveClass('alert-error');

    await user.click(within(saved).getByRole('button', { name: 'close' }));
    expect(screen.queryByText('Saved Colemak')).toBeNull();
    expect(shown('Save failed: offline')).toBeVisible();
  });

  it('offers a skip link to the content, which leaves the address as it is', async () => {
    const user = userEvent.setup();
    renderRoute(LIBRARY, { storage: freshStorage() });
    const skip = await screen.findByRole('link', { name: 'Skip to content' });
    expect(skip).toHaveAttribute('href', '#main');
    // What follows the `#` can be a layout that was never saved, which `#main` would replace.
    const before = location.href;
    await user.click(skip);
    expect(document.activeElement).toBe(document.getElementById('main'));
    expect(location.href).toBe(before);
  });

  it('moves focus into the new view when the route changes', async () => {
    const user = userEvent.setup();
    renderRoute(LIBRARY, { storage: freshStorage() });
    await screen.findByRole('heading', { name: 'Layouts' });

    // The first render must not steal focus from wherever the browser put it.
    expect(document.activeElement).toBe(document.body);

    await user.click(screen.getAllByRole('link', { name: 'Compare' })[0]);

    await waitFor(() => {
      expect(document.activeElement).toBe(document.getElementById('main'));
    });
  });

  it('names the storage state without relying on the tick alone', async () => {
    renderRoute(LIBRARY, { storage: freshStorage() });
    expect(
      await screen.findByRole('button', { name: 'Storage: this browser only' }),
    ).toBeInTheDocument();
  });

  it('closes the narrow-screen menu once a view is chosen, on a tap elsewhere and on Escape', async () => {
    const user = userEvent.setup();
    renderRoute(LIBRARY, { storage: freshStorage() });
    await screen.findByRole('heading', { name: 'Layouts' });
    const summary = screen.getByText('Menu', { selector: 'summary' });
    const menu = summary.closest('details') as HTMLDetailsElement;

    await user.click(summary);
    expect(menu.open).toBe(true);
    await user.click(within(menu).getByRole('link', { name: 'Compare' }));
    await waitFor(() => expect(menu.open).toBe(false));

    await user.click(summary);
    expect(menu.open).toBe(true);
    await user.click(document.getElementById('main') as HTMLElement);
    expect(menu.open).toBe(false);

    await user.click(summary);
    await user.keyboard('{Escape}');
    expect(menu.open).toBe(false);
  });

  it('opens storage settings as a dialog that offers to sign in with GitHub', async () => {
    useGitHubSession.setState({ status: 'signed-out', login: null });
    const user = userEvent.setup();
    renderRoute(LIBRARY, { storage: freshStorage() });

    await user.click(await screen.findByRole('button', { name: /^Storage/ }));

    const dialog = await screen.findByRole('dialog', { name: 'Storage' });
    expect(within(dialog).getByRole('button', { name: 'Sign in with GitHub' })).toBeEnabled();
    expect(within(dialog).queryByLabelText('Access token')).toBeNull();
  });

  it('says a signed-in user’s documents go to their gists, and offers nothing else', async () => {
    useGitHubSession.setState({ status: 'signed-in', login: 'you' });
    const user = userEvent.setup();
    renderRoute(LIBRARY, { storage: freshStorage() });

    await user.click(
      await screen.findByRole('button', { name: 'Storage: this browser and GitHub (@you)' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Storage' });
    expect(within(dialog).getByText(/Signed in as/)).toHaveTextContent('Signed in as @you');
    expect(within(dialog).getByRole('link', { name: 'gists in your account' })).toHaveAttribute(
      'href',
      'https://gist.github.com/you',
    );
    expect(within(dialog).getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(within(dialog).queryByText(/fork/i)).toBeNull();
    expect(within(dialog).queryByRole('link', { name: /Give LayerBench access/ })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'Check again' })).toBeNull();
  });

  it('says so where sign-in is not set up', async () => {
    useGitHubSession.setState({ status: 'unavailable', login: null });
    const user = userEvent.setup();
    renderRoute(LIBRARY, { storage: freshStorage() });

    await user.click(await screen.findByRole('button', { name: 'Storage: this browser only' }));
    const dialog = await screen.findByRole('dialog', { name: 'Storage' });
    expect(
      within(dialog).getByText(/not set up where this copy of the app runs/),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Sign in with GitHub' })).toBeNull();
  });
});

describe('Editing, in Analyze', () => {
  it('has no view of its own in the header', async () => {
    renderRoute(LIBRARY, { storage: freshStorage() });
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(within(nav).queryByRole('link', { name: 'Edit' })).toBeNull();
    expect(within(nav).getByRole('link', { name: 'Analyze' })).toBeInTheDocument();
  });
});

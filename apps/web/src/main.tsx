import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initGitHubSession, returnFromGitHub } from './auth/github-session.js';
import { AnalysisClientProvider, CustomCorporaProvider } from './engine/client-context.js';
import './index.css';
import { createAppRouter } from './router.js';
import { useSession } from './state/session.js';
import { applyTheme, watchSystemTheme } from './state/theme.js';
import { StorageProvider } from './storage/use-storage.js';
import { parsePublicPath, publicEntrySearch } from './url/public-route.js';

/**
 * Never inside another site's frame, where clicks could be steered: the page can hold a GitHub
 * token, and its host sends no header that forbids framing. Production only, since editor preview
 * panes show the dev server in a frame.
 */
const framed = import.meta.env.PROD && window.top !== window.self;

if (!framed) {
  applyTheme(useSession.getState().theme);
  watchSystemTheme(() => useSession.getState().theme);

  // Before the router reads the address: back to the page the user signed in from.
  const back = returnFromGitHub();
  void initGitHubSession(back);

  // A public page (`/layout/<id>/`, `/compare/<a>/<b>/`) is a static document for crawlers; the
  // browser opens the matching interactive view with default settings, with no redirect.
  const publicPath = parsePublicPath(window.location.pathname);
  if (publicPath && !window.location.search) {
    const entry = publicEntrySearch(publicPath);
    window.history.replaceState(null, '', `${entry.pathname}${entry.search}`);
  }

  const router = createAppRouter();

  createRoot(document.getElementById('root') as HTMLElement).render(
    <StrictMode>
      <AnalysisClientProvider>
        <StorageProvider>
          <CustomCorporaProvider>
            <RouterProvider router={router} />
          </CustomCorporaProvider>
        </StorageProvider>
      </AnalysisClientProvider>
    </StrictMode>,
  );
}

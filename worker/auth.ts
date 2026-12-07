/**
 * Sign-in with GitHub for the app on GitHub Pages, which runs no code of its own: a Cloudflare
 * Worker on a separate origin. The web dev server also uses the sign-in handler.
 * `wrangler.jsonc` beside this file says how it is deployed.
 */
import { handleAuth } from '../apps/web/src/server/github-auth.js';
import { handleSharing, type SharingEnv, sweepSharing } from './sharing.js';

export default {
  fetch(
    request: Request,
    env: SharingEnv,
    ctx: { waitUntil(promise: Promise<unknown>): void },
  ): Promise<Response> {
    const { pathname } = new URL(request.url);
    return pathname === '/api/share' || pathname.startsWith('/api/share/')
      ? handleSharing(request, env, ctx)
      : handleAuth(request, env);
  },
  scheduled(event: { scheduledTime: number }, env: SharingEnv): Promise<void> {
    return sweepSharing(env, event.scheduledTime);
  },
};

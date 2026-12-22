import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { type Connect, defineConfig, loadEnv, type Plugin } from 'vite';
import { type AuthEnv, handleAuth } from '../../worker/server/github-auth.js';
import { BEACON_REPORT, BEACON_SCRIPT } from './src/analytics/beacon.js';
import { assertSafeBuildOutput, CHUNK_WARNING_LIMIT_KB } from './src/build/output.js';
import { RAW_ORIGIN } from './src/import/keymap-url.js';
import staticRoutes from './static-routes.json' with { type: 'json' };

/**
 * An origin the build is given, read from the same place Vite reads the page's `import.meta.env`, so
 * the configuration and the page cannot disagree. It must be an https origin and nothing more; unset,
 * or empty as an unset CI variable is, it is none.
 */
function originFrom(name: string, value: string | undefined): string {
  if (!value) return '';
  let origin: string | null = null;
  try {
    origin = new URL(value).origin;
  } catch {
    // Reported below.
  }
  if (origin !== value || !value.startsWith('https://')) {
    throw new Error(
      `${name} must be an https origin such as https://auth.example.com, not "${value}"`,
    );
  }
  return value;
}

/**
 * Where the page may load from and connect to. The bundle contains no inline script, no `eval` and
 * no `new Function` (`assertSafeBuildOutput` refuses a build with one), and the analysis worker is
 * a same-origin module, so `'self'` covers the app's own scripts; inline styles are React writing
 * heat colours and bar widths onto elements. A build given the analytics collector
 * (`analyticsOrigin`) names the collector's `/api/analytics` in `connect-src`. One that also turns
 * Cloudflare Web Analytics on (`webAnalytics`, which the build allows only with the collector)
 * names one third-party script in `script-src`, `BEACON_SCRIPT` in `src/analytics/beacon.ts`, and
 * its report address, `BEACON_REPORT`, in `connect-src`.
 *
 * The GitHub access token and the session it is renewed with are in this page. What keeps them
 * from being sent elsewhere is, first, that the page runs no code but its own and, with Web
 * Analytics on, Cloudflare's script, a decision `SECURITY.md` names. The policy is a second line,
 * limiting what code the page did not mean to run could load or reach. `connect-src` limits the
 * addresses scripts may connect to (`fetch`, `fetchLater`, `XMLHttpRequest`, WebSocket,
 * EventSource, `navigator.sendBeacon` and `<a ping>`) to the page's own origin, the GitHub API,
 * the sign-in server they came from, `RAW_ORIGIN` and the analytics addresses above. `script-src`
 * limits where scripts come from and blocks inline scripts, inline event handlers and `eval`;
 * `object-src 'none'` allows no `<object>` or `<embed>`; `img-src` allows images only from the
 * page's own origin and `data:` URLs; `base-uri 'self'` keeps a `<base>` element from pointing
 * relative addresses at another origin; `form-action 'none'` allows no form submission; and
 * `default-src 'self'` is the fallback for the kinds of load not listed, such as frames and media.
 * Navigating the page other than by a form, or opening a window, to another address is outside
 * every directive here.
 *
 * `RAW_ORIGIN`, in `src/import/keymap-url.ts`, is GitHub's own file server, which only serves the
 * files GitHub gives an address: the community layouts are read from it, and so is a keymap-drawer
 * file that Import fetches by its address. It is the whole host, not the folder of the community
 * layouts, because an address is the reader's to give; the code refuses every other host before
 * asking.
 */
export function contentSecurityPolicy(
  authOrigin: string,
  analyticsOrigin = '',
  webAnalytics = false,
): string {
  if (
    analyticsOrigin &&
    !/^https:\/\/layerbench-analytics(?:-staging)?\.rafaelromao\.workers\.dev$/.test(
      analyticsOrigin,
    )
  )
    throw Error('Unexpected analytics collector');
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    `script-src 'self'${webAnalytics ? ` ${BEACON_SCRIPT}` : ''}`,
    "worker-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self' https://api.github.com ${RAW_ORIGIN}${authOrigin ? ` ${authOrigin}` : ''}${analyticsOrigin ? ` ${analyticsOrigin}/api/analytics` : ''}${webAnalytics ? ` ${BEACON_REPORT}` : ''}`,
    "form-action 'none'",
  ].join('; ');
}

/**
 * What GitHub Pages needs to serve a single-page app, and what the page must say for itself.
 *
 * Pages sends no headers a site can choose, so the policy travels as a meta tag, written here so it
 * cannot drift from what the build checks. `frame-ancestors`, which a meta tag cannot carry, is the
 * check at the top of `main.tsx` instead. Each public route gets an entry document so static hosts
 * return successful responses to shared links; `404.html` remains the fallback for unknown paths.
 */
function staticHosting(policy: string): Plugin {
  return {
    name: 'static-hosting',
    apply: 'build',
    /**
     * `script-src 'self'` fails silently in the browser: the page just does not work. A dependency
     * that starts calling `eval`, or a plugin that inlines a script, would only show up in
     * production, so the build refuses to produce output the policy would block.
     */
    generateBundle(_options, bundle) {
      assertSafeBuildOutput(bundle);
    },
    transformIndexHtml: {
      order: 'post',
      handler: (html) =>
        html.replace(
          '<meta charset="UTF-8" />',
          `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
        ),
    },
    closeBundle() {
      const dir = resolve(import.meta.dirname, 'dist');
      const index = resolve(dir, 'index.html');
      if (!existsSync(index)) return;
      copyFileSync(index, resolve(dir, '404.html'));
      for (const route of staticRoutes) {
        const routeDir = resolve(dir, route.slice(1));
        mkdirSync(routeDir, { recursive: true });
        copyFileSync(index, resolve(routeDir, 'index.html'));
      }
    },
  };
}

/** The landing page: static files, written by hand in `docs/site`, with no build of their own. */
const LANDING = resolve(import.meta.dirname, '../../docs/site');

const LANDING_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

/**
 * The landing page, on the dev server only, at `/about/`: it is published on its own (see
 * `.github/workflows/pages.yml`), where the header's About link leads, and served here from
 * `docs/site` so it can be worked on beside the app its links open. Its paths are relative, so the
 * page must be asked for with the trailing slash; `/about` alone is sent there.
 */
function landingPage(): Plugin {
  return {
    name: 'landing-page',
    configureServer(server) {
      server.middlewares.use('/about', (req, res, next) => {
        const path = decodeURIComponent((req.url ?? '/').split('?')[0]);
        if (req.originalUrl?.split('?')[0] === '/about') {
          res.writeHead(301, { Location: '/about/' });
          res.end();
          return;
        }
        const file = resolve(LANDING, `.${path.endsWith('/') ? `${path}index.html` : path}`);
        if (!file.startsWith(`${LANDING}${sep}`) || !existsSync(file) || !statSync(file).isFile()) {
          next();
          return;
        }
        res.setHeader('Content-Type', LANDING_TYPES[extname(file)] ?? 'application/octet-stream');
        res.end(readFileSync(file));
      });
    },
  };
}

const AUTH_ENV_KEYS = [
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
  'SESSION_SECRET',
  'ALLOWED_ORIGINS',
  'LAYERBENCH_APP_ID',
  'LAYERBENCH_APP_PRIVATE_KEY',
] as const;

/**
 * Sign-in with GitHub on the dev and preview servers: the same handler the Worker runs in
 * production (`worker/auth.ts`), on the page's own origin, with its settings read from
 * `.env.local`. With none there, the app says sign-in is not set up, and works in the browser
 * alone as it does on any static host.
 */
function githubAuth(): Plugin {
  let env: AuthEnv = {};
  const middleware: Connect.NextHandleFunction = (req, res, next) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('error', next);
    req.on('end', () => {
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) {
        if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
      }
      const url = `http://${req.headers.host ?? 'localhost'}${req.originalUrl ?? req.url ?? '/'}`;
      const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
      handleAuth(new Request(url, { method: req.method, headers, body }), env)
        .then(async (response) => {
          res.statusCode = response.status;
          response.headers.forEach((value, name) => {
            res.setHeader(name, value);
          });
          res.end(new Uint8Array(await response.arrayBuffer()));
        })
        .catch(next);
    });
  };
  return {
    name: 'github-auth',
    configResolved(config) {
      // With the prefix '', `loadEnv` returns every variable of the mode's `.env` files and of the
      // process, not only the `VITE_` ones: the sign-in secrets among them. This runs on every
      // command, the build's too. Only `AUTH_ENV_KEYS` are kept, and only the dev and preview
      // servers' handler above, in their Node process, uses them; nothing read here may reach the
      // page. A secret never takes a `VITE_` name either: Vite exposes those to the page's code.
      const all = loadEnv(
        config.mode,
        typeof config.envDir === 'string' ? config.envDir : config.root,
        '',
      );
      env = Object.fromEntries(AUTH_ENV_KEYS.map((key) => [key, all[key]]));
    },
    configureServer(server) {
      server.middlewares.use('/api/auth', middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/auth', middleware);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, 'VITE_');
  // Where the sign-in server is when it is not the page's own origin: the Worker on its own domain
  // (`worker/`). It becomes part of the policy. Unset on the dev server, whose middleware above
  // answers on the page's own origin.
  const authOrigin = originFrom('VITE_AUTH_ORIGIN', env.VITE_AUTH_ORIGIN);
  // Only the page reads this one (`share-decision.ts`); it is checked here, before it is built in.
  originFrom('VITE_PUBLIC_ORIGIN', env.VITE_PUBLIC_ORIGIN);
  const collector =
    mode === 'production' && env.VITE_ANALYTICS_ENABLED === 'true' ? env.VITE_ANALYTICS_ORIGIN : '';
  if (mode === 'production' && env.VITE_ANALYTICS_ENABLED === 'true' && !collector)
    throw Error('Missing analytics collector');
  const beacon = collector ? (env.VITE_WEB_ANALYTICS_TOKEN ?? '') : '';
  if (beacon && !/^[0-9a-f]{32}$/.test(beacon)) throw Error('Invalid Web Analytics token');
  return {
    // The app is served from the root of a domain of its own (layerbench.github.io), so the
    // default is what production uses; VITE_BASE exists for a copy served from a subdirectory,
    // such as a fork's GitHub Pages project site.
    base: process.env.VITE_BASE ?? '/',
    plugins: [
      react(),
      tailwindcss(),
      staticHosting(contentSecurityPolicy(authOrigin, collector, Boolean(beacon))),
      landingPage(),
      githubAuth(),
    ],
    worker: {
      format: 'es',
    },
    build: {
      target: 'es2022',
      sourcemap: false,
      chunkSizeWarningLimit: CHUNK_WARNING_LIMIT_KB,
    },
    server: {
      // The GitHub App's callback names this port; another one would send sign-in elsewhere.
      port: 4011,
      strictPort: true,
    },
  };
});

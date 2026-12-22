/**
 * Sign-in with GitHub, the one part of the app that runs on a server: a Cloudflare Worker in
 * production (`worker/auth.ts`), on a domain of its own, and the dev server's middleware locally.
 *
 * It exists because GitHub hands out tokens only to whoever knows the app's client secret, and a
 * page cannot keep a secret. It stores nothing. The page makes the trip to GitHub itself and hands
 * over the code it comes back with; it gets the short-lived access token, and the session: both
 * tokens sealed with a key only this side has, which the page keeps and sends back to have the
 * access token renewed.
 *
 * The page is on another site (github.io is a public suffix), where cookies would be third-party
 * ones that browsers block, so none are used: every endpoint is a POST with a JSON body, answered
 * only to the origins it is told to serve.
 *
 * One endpoint does more: `submit`, which opens a pull request proposing a signed-in user's layout
 * as a community layout (`submit.ts`), as the GitHub App, with a key only this side has. That
 * writes to GitHub; this side still keeps nothing.
 *
 * Built on Web APIs only (`fetch`, `crypto.subtle`), which both runtimes provide.
 */

// By path rather than by package, as in `submit.ts`.
import { libraryAction } from '../../../../packages/core/src/layouts/library-edit/request.js';
import { installationToken } from './github-app.js';
import {
  bundle,
  checkLayout,
  type LibraryAnswer,
  propose,
  remove,
  type Target,
  targetOf,
} from './library.js';
import { client, LIBRARY_REPO } from './pull-request.js';
import {
  checkSubmission,
  MAX_LAYOUT_BYTES,
  SUBMIT_REPO,
  type SubmitAnswer,
  submit,
} from './submit.js';

export interface AuthEnv {
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  /** 32 random bytes in base64: the key sessions are sealed with. A new one signs everyone out. */
  SESSION_SECRET?: string;
  /** Comma-separated origins of the pages that may sign in here, besides this host's own. */
  ALLOWED_ORIGINS?: string;
  /**
   * The GitHub App's numeric id, which the pull requests are opened as. Unset, Submit and the
   * Library's changes report themselves not set up.
   */
  LAYERBENCH_APP_ID?: string;
  /** The GitHub App's private key, the PEM file GitHub downloads. */
  LAYERBENCH_APP_PRIVATE_KEY?: string;
}

/** What `session` and `token` answer. */
export interface SessionAnswer {
  available: boolean;
  signedIn: boolean;
  /** Public: the page names the app with it when it sends the browser to GitHub. */
  clientId?: string;
  login?: string;
  accountId?: number;
  token?: string;
  /** Epoch milliseconds; null for a token that does not expire. */
  expiresAt?: number | null;
  /** A new sealed session, for the page to keep in place of the one it sent. */
  session?: string;
  /** Whether the user may change the Library: GitHub lets them push to its repository. */
  maintainer?: boolean;
}

interface Session {
  access: string;
  accessExpiresAt: number | null;
  refresh: string | null;
  refreshExpiresAt: number | null;
  login: string;
  accountId?: number;
  /** Epoch milliseconds after which the session is refused, wherever the page kept it. */
  expiresAt: number;
}

interface TokenGrant {
  access_token: string;
  expires_in?: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
}

const GITHUB = 'https://github.com';
const API = 'https://api.github.com';
/** GitHub refuses API requests without one, and a server's fetch sends none of its own. */
const USER_AGENT = 'LayerBench';
/** The page is handed a token only while it has this long left; otherwise it is renewed first. */
const RENEW_MARGIN_MS = 5 * 60_000;
/** A session whose tokens never expire is still forgotten after half a year. */
const SESSION_FALLBACK_MAX_AGE_MS = 180 * 24 * 3600_000;

/**
 * What a request may carry. Anything else is turned away before GitHub is asked, since every call
 * made there is made with the app's secret.
 */
const MAX_BODY_BYTES = 8 * 1024;
const MAX_SESSION_LENGTH = 2048;
/** Submit's request carries a whole layout beside the session. */
const MAX_SUBMIT_BODY_BYTES = MAX_LAYOUT_BYTES + MAX_SESSION_LENGTH + 1024;
/** RFC 7636's alphabet and lengths. */
const VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;
const CODE = /^[\w-]{1,128}$/;

interface Config {
  clientId: string;
  clientSecret: string;
  key: CryptoKey;
}

// ---------------------------------------------------------------------------------------------
// Encoding and encryption

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function importKey(secret: string): Promise<CryptoKey | null> {
  try {
    const raw = fromBase64(secret.trim());
    if (raw.length !== 32) return null;
    return await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  } catch {
    return null;
  }
}

async function seal(key: CryptoKey, value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(value));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  const out = new Uint8Array(iv.length + sealed.length);
  out.set(iv);
  out.set(sealed, iv.length);
  return base64url(out);
}

/** The value, or null for anything not sealed with this key: a forged or stale session. */
async function unseal<T>(key: CryptoKey, text: string): Promise<T | null> {
  try {
    const bytes = fromBase64(text);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(0, 12) },
      key,
      bytes.slice(12),
    );
    return JSON.parse(new TextDecoder().decode(plain)) as T;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Responses

type Extra = Record<string, string>;

function respond(status: number, body: string | null, extra: Extra): Response {
  return new Response(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      ...extra,
    },
  });
}

/** Error bodies say what kind of failure it was and nothing more: never what GitHub answered. */
function json(body: unknown, status: number, cors: Extra): Response {
  return respond(status, JSON.stringify(body), { 'Content-Type': 'application/json', ...cors });
}

// ---------------------------------------------------------------------------------------------
// GitHub

/** GitHub answers a refused exchange with 200 and an `error` field, so both are checked. */
async function requestToken(params: Record<string, string>): Promise<TokenGrant | null> {
  const res = await fetch(`${GITHUB}/login/oauth/access_token`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': USER_AGENT,
    },
    body: new URLSearchParams(params).toString(),
  });
  if (!res.ok) return null;
  const body = (await res.json()) as Partial<TokenGrant> & { error?: string };
  if (body.error || typeof body.access_token !== 'string') return null;
  return body as TokenGrant;
}

async function profileOf(access: string): Promise<{ login: string; accountId?: number } | null> {
  const res = await fetch(`${API}/user`, {
    headers: {
      Authorization: `Bearer ${access}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': USER_AGENT,
    },
  });
  if (!res.ok) return null;
  const { login, id } = (await res.json()) as { login?: unknown; id?: unknown };
  if (typeof login !== 'string') return null;
  const accountId = typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? id : undefined;
  return { login, accountId };
}

async function loginOf(access: string): Promise<string | null> {
  return (await profileOf(access))?.login ?? null;
}

function sessionFrom(grant: TokenGrant, profile: Pick<Session, 'login' | 'accountId'>): Session {
  const now = Date.now();
  const refreshExpiresAt = grant.refresh_token_expires_in
    ? now + grant.refresh_token_expires_in * 1000
    : null;
  return {
    access: grant.access_token,
    accessExpiresAt: grant.expires_in ? now + grant.expires_in * 1000 : null,
    refresh: grant.refresh_token ?? null,
    refreshExpiresAt,
    login: profile.login,
    accountId: profile.accountId,
    expiresAt: refreshExpiresAt ?? now + SESSION_FALLBACK_MAX_AGE_MS,
  };
}

/** The session the page sent, while it is good: sealed with this key and not past its time. */
async function sessionOf(
  body: Record<string, unknown>,
  config: Pick<Config, 'key'>,
): Promise<Session | null> {
  const sealed = body.session;
  if (typeof sealed !== 'string' || sealed.length > MAX_SESSION_LENGTH) return null;
  const session = await unseal<Session>(config.key, sealed);
  if (!session || typeof session.expiresAt !== 'number' || session.expiresAt < Date.now()) {
    return null;
  }
  return session;
}

/** Only GitHub can supply the account ID, and only through an authenticated seal. */
export async function sharingAccount(sealed: unknown, secret: string): Promise<number | null> {
  if (typeof sealed !== 'string' || sealed.length > MAX_SESSION_LENGTH) return null;
  const key = await importKey(secret);
  if (!key) return null;
  const session = await sessionOf({ session: sealed }, { key });
  return session?.accountId ?? null;
}

async function signedIn(base: SessionAnswer, session: Session): Promise<SessionAnswer> {
  return {
    ...base,
    signedIn: true,
    login: session.login,
    accountId: session.accountId,
    token: session.access,
    expiresAt: session.accessExpiresAt,
    maintainer: await maintainerOf(session.access),
  };
}

/**
 * Whether GitHub says the user may push to the Library's repository, asked with their own token:
 * a maintainer, who may change the Library from the app. Anything but a yes is a no.
 */
export async function maintainerOf(access: string): Promise<boolean> {
  try {
    const res = await fetch(`${API}/repos/${LIBRARY_REPO}`, {
      headers: {
        Authorization: `Bearer ${access}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': USER_AGENT,
      },
    });
    if (!res.ok) return false;
    const { permissions: p } = (await res.json()) as { permissions?: Record<string, unknown> };
    return p?.push === true || p?.maintain === true || p?.admin === true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------------------------
// Endpoints

function baseAnswer(config: Config): SessionAnswer {
  return {
    available: true,
    signedIn: false,
    clientId: config.clientId,
  };
}

/** The page's way back from GitHub, traded for tokens. */
async function token(
  body: Record<string, unknown>,
  origin: string,
  config: Config,
  cors: Extra,
): Promise<Response> {
  const { code, verifier, redirectUri } = body;
  if (
    typeof code !== 'string' ||
    !CODE.test(code) ||
    typeof verifier !== 'string' ||
    !VERIFIER.test(verifier) ||
    typeof redirectUri !== 'string' ||
    originOf(redirectUri) !== origin
  ) {
    return json({ error: 'bad request' }, 400, cors);
  }

  const base = baseAnswer(config);
  try {
    const grant = await requestToken({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    });
    if (!grant) return json(base, 200, cors);
    const profile = await profileOf(grant.access_token);
    if (!profile) return json(base, 200, cors);
    const started = sessionFrom(grant, profile);
    return json(
      { ...(await signedIn(base, started)), session: await seal(config.key, started) },
      200,
      cors,
    );
  } catch {
    return json({ error: 'GitHub could not be reached' }, 502, cors);
  }
}

/**
 * The page's access token, renewed first when it is about to expire, or at once when the page says
 * GitHub turned it down (`renew: true`): revoked, it would otherwise be handed back until it
 * expired. GitHub's refresh tokens work once, so the page asks one tab at a time (see
 * `src/auth/github-session.ts`), and keeps the new session this hands back in place of the one it
 * sent. A session that cannot be renewed is over.
 */
async function session(
  body: Record<string, unknown>,
  config: Config,
  cors: Extra,
): Promise<Response> {
  const base = baseAnswer(config);
  const current = await sessionOf(body, config);
  if (!current) return json(base, 200, cors);

  const now = Date.now();
  const fresh =
    body.renew !== true &&
    (current.accessExpiresAt === null || current.accessExpiresAt - now > RENEW_MARGIN_MS);
  if (fresh) return json(await signedIn(base, current), 200, cors);
  if (!current.refresh || (current.refreshExpiresAt !== null && current.refreshExpiresAt < now)) {
    return json(base, 200, cors);
  }

  let grant: TokenGrant | null;
  try {
    grant = await requestToken({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: 'refresh_token',
      refresh_token: current.refresh,
    });
  } catch {
    // GitHub could not be reached: the session may still be good, so the page keeps it for a retry.
    return json({ error: 'GitHub could not be reached' }, 502, cors);
  }
  if (!grant) return json(base, 200, cors);

  const renewed = sessionFrom(grant, current);
  return json(
    { ...(await signedIn(base, renewed)), session: await seal(config.key, renewed) },
    200,
    cors,
  );
}

async function logout(
  body: Record<string, unknown>,
  config: Config,
  cors: Extra,
): Promise<Response> {
  const current = await sessionOf(body, config);
  if (current) {
    // Revoked as a courtesy; the page forgets the session whether or not GitHub answers.
    await fetch(`${API}/applications/${encodeURIComponent(config.clientId)}/token`, {
      method: 'DELETE',
      headers: {
        Authorization: `Basic ${btoa(`${config.clientId}:${config.clientSecret}`)}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': USER_AGENT,
      },
      body: JSON.stringify({ access_token: current.access }),
    }).catch(() => {});
  }
  return respond(204, null, cors);
}

/**
 * A signed-in user's layout, proposed as a community layout. The session must be good, and its
 * token still honoured by GitHub as the login it names, so a session signed out of elsewhere cannot
 * submit; the page renews the token first. The layout is checked before the App's key is used.
 */
async function submitRoute(
  body: Record<string, unknown>,
  config: Config,
  env: AuthEnv,
  cors: Extra,
): Promise<Response> {
  const answer = (status: number, value: SubmitAnswer) => json(value, status, cors);
  const current = await sessionOf(body, config);
  if (!current) return answer(401, { error: 'signed out' });
  const checked = checkSubmission(body.layout);
  if (!checked.ok) return answer(422, { error: 'not accepted', reason: checked.reason });
  if (!env.LAYERBENCH_APP_ID || !env.LAYERBENCH_APP_PRIVATE_KEY) {
    return answer(503, { error: 'Submit is not set up' });
  }
  try {
    if ((await loginOf(current.access)) !== current.login) {
      return answer(401, { error: 'signed out' });
    }
    const token = await installationToken(
      { appId: env.LAYERBENCH_APP_ID, privateKey: env.LAYERBENCH_APP_PRIVATE_KEY },
      SUBMIT_REPO,
    );
    if (!token) return answer(503, { error: 'Submit is not set up' });
    const result = await submit(
      body.layout as Record<string, unknown>,
      checked,
      current.login,
      token,
    );
    return answer(result.status, result.answer);
  } catch {
    return answer(502, { error: 'GitHub could not be reached' });
  }
}

/**
 * A change to the Library: one anyone signed in proposes to a bundled or community layout
 * (`propose`), or a maintainer's delete or bundle (`maintain`). As for Submit, the session must be
 * good and its token still the login it names, and what is sent is checked before the App's key is
 * used; a maintainer's is refused, writing nothing, unless GitHub lets the user push.
 */
async function libraryRoute(
  route: 'propose' | 'maintain',
  body: Record<string, unknown>,
  config: Config,
  env: AuthEnv,
  cors: Extra,
): Promise<Response> {
  const answer = (status: number, value: LibraryAnswer) => json(value, status, cors);
  const current = await sessionOf(body, config);
  if (!current) return answer(401, { error: 'signed out' });
  // Anyone proposes a change; a maintainer deletes or bundles, and nothing else.
  const action = libraryAction(route === 'propose' ? 'change' : body.action);
  if (action === null || (route === 'maintain' && action === 'change')) {
    return answer(400, { error: 'bad request' });
  }
  const kinds: Target['kind'][] =
    action === 'bundle' ? ['custom', 'community'] : ['bundled', 'community'];
  const target = targetOf(body.target, kinds);
  if (!target) return answer(400, { error: 'bad request' });
  const checked = action === 'delete' ? null : checkLayout(body.layout, target.id);
  if (checked && !checked.ok) return answer(422, { error: 'not accepted', reason: checked.reason });
  if (!env.LAYERBENCH_APP_ID || !env.LAYERBENCH_APP_PRIVATE_KEY) {
    return answer(503, { error: 'Library changes are not set up' });
  }
  try {
    if ((await loginOf(current.access)) !== current.login) {
      return answer(401, { error: 'signed out' });
    }
    if (route === 'maintain' && !(await maintainerOf(current.access))) {
      return answer(403, { error: 'not a maintainer' });
    }
    const token = await installationToken(
      { appId: env.LAYERBENCH_APP_ID, privateKey: env.LAYERBENCH_APP_PRIVATE_KEY },
      LIBRARY_REPO,
    );
    if (!token) return answer(503, { error: 'Library changes are not set up' });
    const gh = client(token);
    const result =
      action === 'delete'
        ? await remove(gh, target, current.login)
        : checked?.ok && action === 'change'
          ? await propose(gh, target, body.layout, checked, current.login)
          : checked?.ok
            ? await bundle(
                gh,
                target,
                body.layout,
                checked,
                current.login,
                body.action === 'promote' ? 'promote' : 'bundle',
              )
            : { status: 400, answer: { error: 'bad request' } };
    return answer(result.status, result.answer);
  } catch {
    return answer(502, { error: 'GitHub could not be reached' });
  }
}

async function configFrom(env: AuthEnv): Promise<Config | null> {
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET || !env.SESSION_SECRET) return null;
  const key = await importKey(env.SESSION_SECRET);
  if (!key) return null;
  return {
    clientId: env.GITHUB_CLIENT_ID,
    clientSecret: env.GITHUB_CLIENT_SECRET,
    key,
  };
}

// ---------------------------------------------------------------------------------------------
// Who may ask

function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/**
 * The calling page's origin, when it may sign in here: one of `ALLOWED_ORIGINS`, or this host's
 * own, which is how the dev server's pages call it. Browsers name the origin of every request this
 * gets (each is a POST or a preflight), so a request without one did not come from a page.
 */
function allowedOrigin(request: Request, env: AuthEnv): string | null {
  const origin = request.headers.get('Origin');
  if (!origin || origin === 'null') return null;
  if (origin === new URL(request.url).origin) return origin;
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim());
  return allowed.includes(origin) ? origin : null;
}

/** The JSON object a request carries, or null for anything else. */
async function bodyOf(request: Request, max: number): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get('Content-Length') ?? 0) > max) return null;
  const text = await request.text();
  if (text.length > max) return null;
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Everything under `/api/auth/`. */
export async function handleAuth(request: Request, env: AuthEnv): Promise<Response> {
  const origin = allowedOrigin(request, env);
  // No CORS headers: the browser keeps the answer from the page that asked.
  if (!origin) return json({ error: 'forbidden' }, 403, {});
  // On every answer, errors too, so the page can tell "GitHub is down" from "no sign-in here".
  const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };

  const route = new URL(request.url).pathname.replace(/^\/api\/auth\/?/, '');
  if (request.method === 'OPTIONS') {
    return respond(204, null, {
      ...cors,
      'Access-Control-Allow-Methods': 'POST',
      'Access-Control-Allow-Headers': 'Content-Type',
      // Chromium's ceiling; without it a page load would send a preflight before nearly every call.
      'Access-Control-Max-Age': '7200',
    });
  }
  const routes = ['session', 'token', 'logout', 'submit', 'propose', 'maintain'];
  if (request.method !== 'POST' || !routes.includes(route)) {
    return json({ error: 'not found' }, 404, cors);
  }
  // A JSON body is what makes the browser ask first, so other sites cannot post blind.
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) {
    return json({ error: 'expected JSON' }, 415, cors);
  }
  const carriesLayout = route === 'submit' || route === 'propose' || route === 'maintain';
  const body = await bodyOf(request, carriesLayout ? MAX_SUBMIT_BODY_BYTES : MAX_BODY_BYTES);
  if (!body) return json({ error: 'bad request' }, 400, cors);

  const config = await configFrom(env);
  if (route === 'logout') return config ? logout(body, config, cors) : respond(204, null, cors);
  if (route === 'submit') {
    return config
      ? submitRoute(body, config, env, cors)
      : json({ error: 'Submit is not set up' } satisfies SubmitAnswer, 503, cors);
  }
  if (route === 'propose' || route === 'maintain') {
    return config
      ? libraryRoute(route, body, config, env, cors)
      : json({ error: 'Library changes are not set up' } satisfies LibraryAnswer, 503, cors);
  }
  if (!config)
    return json({ available: false, signedIn: false } satisfies SessionAnswer, 200, cors);
  return route === 'token' ? token(body, origin, config, cors) : session(body, config, cors);
}

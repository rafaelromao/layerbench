/**
 * Where LayerBench is published, for the page and the Workers alike, so this file imports nothing.
 * Links people hold and what the Workers accept depend on these, so a move changes them here and in
 * what cannot import them: `index.html`, `docs/site`, the workflows, `worker/wrangler.jsonc`, the
 * documents, and core, which takes nothing from outside itself (`references.ts`, `generate.ts`).
 */

/** The app's origin, with no trailing slash. */
export const APP_ORIGIN = 'https://layerbench.github.io';

/** The origin the landing page is served from, which other pages of its owner share. */
export const LANDING_ORIGIN = 'https://rafaelromao.github.io';

/**
 * The landing page: what LayerBench is for, how far to trust it and how it compares. It is a static
 * page published on its own (`docs/site`) rather than a view of the app, so the app links to it as
 * to any other site.
 */
export const LANDING_URL = `${LANDING_ORIGIN}/layerbench/`;

/** Its section on what is measured of a visit. */
export const PRIVACY_URL = `${LANDING_URL}#privacy`;

/** The repository on GitHub, as its API and its raw files name it. */
export const REPOSITORY = 'rafaelromao/layerbench';

/** Its page. */
export const REPOSITORY_URL = `https://github.com/${REPOSITORY}`;

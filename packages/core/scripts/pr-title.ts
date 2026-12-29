import { pullTitleFailure } from '../src/convention/pr-title.js';
import { withinTimeLimit } from '../src/tooling/time-limit.js';

/**
 * The check on a pull request's title (`.github/workflows/pr-title.yml`), run on the title the pull
 * request has now: `pnpm pr-title`, which bundles this file into `dist/` and runs it with Node.
 * `PR_TITLE` is the title, passed in the environment and never written into a command, so a title
 * cannot be one. A title that does not follow the convention ends it with exit code 1 and says why;
 * with no `PR_TITLE` it does nothing (the root's `pnpm pr-title` asks for one first).
 *
 *   PR_TITLE='fix(library): change enthium' pnpm pr-title
 */
await withinTimeLimit('pnpm pr-title', 30_000, () => {
  const failure = pullTitleFailure(process.env.PR_TITLE);
  if (failure) {
    console.error(failure);
    process.exitCode = 1;
  }
});

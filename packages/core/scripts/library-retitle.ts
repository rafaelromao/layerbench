import { corePath } from '../src/golden/paths.js';
import { LIBRARY_REQUEST } from '../src/layouts/library-edit/request.js';
import { writeRetitle } from '../src/layouts/library-edit/retitle.js';
import { withinTimeLimit } from '../src/tooling/time-limit.js';

/**
 * The title a Library request's pull request should have, for CI on a `library/**` branch (see
 * `.github/workflows/library-edit.yml`): `pnpm library-retitle`, which bundles this file into
 * `dist/` and runs it with Node. `PR_TITLE` is the title it has now, passed in the environment and
 * never written into a command; `RETITLE_OUT` is the file the new title is written to, which is
 * empty when the title is fine as it is (`retitle.ts`). With no `RETITLE_OUT` it does nothing.
 *
 *   PR_TITLE='Library: change enthium' RETITLE_OUT=title.txt pnpm library-retitle
 */
const out = process.env.RETITLE_OUT;
if (out !== undefined) {
  await withinTimeLimit('pnpm library-retitle', 30_000, () => {
    const title = writeRetitle(corePath(`../../${LIBRARY_REQUEST}`), process.env.PR_TITLE, out);
    console.log(title ? `retitle: ${title}` : 'retitle: none');
  });
}

import { corePath } from '../src/golden/paths.js';
import { BUNDLED_LAYOUTS } from '../src/layouts/index.js';
import { applyRequest } from '../src/layouts/library-edit/apply.js';
import { withinTimeLimit } from '../src/tooling/time-limit.js';

/**
 * The writer of a Library request, for CI on a `library/**` branch (see
 * `.github/workflows/library-edit.yml`): `pnpm library-edit`, which bundles this file into `dist/`
 * and runs it with Node.
 *
 * It applies `.library/request.json` to the repository and deletes it; with no request it does
 * nothing. A request it refuses ends it with an error, writing nothing. Then `pnpm languages` writes
 * the bundled layouts' Efforts again and `pnpm goldens` their documents.
 */
await withinTimeLimit('pnpm library-edit', 30_000, () => {
  const bundled = BUNDLED_LAYOUTS.map((l) => ({ id: l.id as string, name: l.name }));
  const request = applyRequest(corePath('../../'), bundled);
  console.log(request ? `applied: ${request.action} ${request.id}` : 'no request');
});

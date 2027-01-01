// By path rather than by package, as in `submit.ts`: the dev server's config bundles what it
// imports by path.
import { MAX_LAYOUT_BYTES, type SubmitAnswer } from '../../apps/web/src/contract/sign-in.js';
import { libraryPull } from '../../packages/core/src/convention/library-title.js';
import { compileLayout, messageOf } from '../../packages/core/src/layout/compile.js';
import { BUNDLED_IDS } from '../../packages/core/src/layouts/bundled-ids.js';
import { documentLayout } from '../../packages/core/src/layouts/document-layouts.js';
import {
  keptInLibrary,
  LIBRARY_REQUEST,
  type LibraryAction,
  type LibraryRequest,
  requestText,
} from '../../packages/core/src/layouts/library-edit/request.js';
import { isDocumentId } from '../../packages/core/src/storage/ids.js';
import {
  codeSpan,
  exists,
  type FileChange,
  type GitHub,
  GitHubRefused,
  openOrUpdate,
  openPull,
  overLimit,
} from './pull-request.js';
import { SUBMIT_BASE, type SubmitResult } from './submit.js';

/**
 * Changes to the Library, as pull requests the App opens: a change anyone signed in proposes to a
 * bundled or community layout, and a maintainer's delete or bundle. A bundled layout is code and
 * documents on develop, so its pull request carries a request (`.library/request.json`) that CI
 * applies on the branch; a community layout is one file on `layerbench-data`, so its pull request
 * changes that file. Merging is the maintainer's acceptance. Everything sent is untrusted: checked
 * as the app checks it before GitHub is asked anything, and none of its text reaches a pull request
 * but inside code spans.
 */

export type LibraryAnswer = SubmitAnswer;

/** Where a layout is: in the Library, in the community, or kept by whoever sends it. */
export interface Target {
  kind: 'bundled' | 'community' | 'custom';
  id: string;
}

/** The branch a change to a bundled layout goes into: it reaches the app with the next release. */
const LIBRARY_BASE = 'develop';

/**
 * The longest id a target may have, for its id goes into paths and branch names. Not the 64 of a
 * public address: a layout's id is made from its name, which has no length limit, so an id is as
 * long as the layout that carries it may be. A layout sent beside a target must have its id, and
 * a community layout came in through Submit with its own.
 */
export const MAX_TARGET_ID_LENGTH = MAX_LAYOUT_BYTES;

/** A target as sent, of one of the kinds asked for; or null. */
export function targetOf(value: unknown, kinds: readonly Target['kind'][]): Target | null {
  if (!value || typeof value !== 'object') return null;
  const { kind, id } = value as Record<string, unknown>;
  if (typeof id !== 'string' || id.length > MAX_TARGET_ID_LENGTH || !isDocumentId(id)) return null;
  return kinds.includes(kind as Target['kind']) ? { kind: kind as Target['kind'], id } : null;
}

/** A layout sent for `id`: exactly as LayerBench saves it, under that id; or why not. */
export function checkLayout(
  doc: unknown,
  id: string,
): { ok: true; name: string; author: string } | { ok: false; reason: string } {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    return { ok: false, reason: 'no layout was sent' };
  }
  if (new TextEncoder().encode(JSON.stringify(doc)).length > MAX_LAYOUT_BYTES) {
    return { ok: false, reason: `the layout is larger than ${MAX_LAYOUT_BYTES / 1024} KB` };
  }
  try {
    const layout = documentLayout(id, doc);
    compileLayout(layout);
    return { ok: true, name: layout.name, author: layout.author ?? '' };
  } catch (e) {
    return { ok: false, reason: messageOf(e) };
  }
}

const refused = (status: number, error: string, reason: string): SubmitResult => ({
  status,
  answer: { error, reason },
});

const notBundled = (id: string) =>
  refused(422, 'not accepted', `no bundled layout has the id "${id}"`);

/** The branches of the changes `login` has proposed: to a bundled layout or to a community one. */
const proposals = (login: string) => [`library/${login}/change/`, `data/${login}/change/`];

/** A refusal when `login` has as many proposals open as one may and `branch` is not one of them. */
const tooMany = (gh: GitHub, login: string, branch: string) =>
  overLimit(gh, proposals(login), branch, 'changes proposed');

/**
 * A pull request into develop that carries a request for CI to apply. A delete or bundle asked again
 * while its pull request is open is answered with it, unchanged: CI has applied the request there,
 * and the same one again it would refuse. `asked` is the action as it was asked for, which is what
 * the request says.
 */
async function requestPull(
  gh: GitHub,
  request: LibraryRequest & { action: LibraryAction },
  login: string,
  pull: { title: string; commit: string },
  what: string,
  asked: LibraryRequest['action'] = request.action,
): Promise<SubmitResult> {
  const branchOf = (action: LibraryRequest['action']) => `library/${login}/${action}/${request.id}`;
  const branch = branchOf(request.action);
  if (request.action !== 'change') {
    const open =
      (await openPull(gh, LIBRARY_BASE, branch)) ??
      // One opened before #402, when bundling was called promote.
      (request.action === 'bundle' ? await openPull(gh, LIBRARY_BASE, branchOf('promote')) : null);
    if (open) return { status: 200, answer: { url: open, reused: true, unchanged: true } };
  }
  const changes: FileChange[] = [[LIBRARY_REQUEST, requestText({ ...request, action: asked })]];
  const { url, reused } = await openOrUpdate(gh, {
    base: LIBRARY_BASE,
    branch,
    changes,
    message: `${pull.commit}\n\nAsked by @${login} with LayerBench.`,
    title: pull.title,
    body: [
      `${what}, asked by @${login} with LayerBench.`,
      '',
      `The \`library-edit\` workflow applies \`${LIBRARY_REQUEST}\` on this branch, writes the bundled layouts' Efforts and the goldens again and pushes the result, and CI then checks it. Merging it changes the Library with the next release.`,
    ].join('\n'),
  });
  return reused ? { status: 200, answer: { url, reused } } : { status: 201, answer: { url } };
}

/** A pull request into `layerbench-data` that puts or deletes one community file. */
async function dataPull(
  gh: GitHub,
  change: FileChange,
  login: string,
  action: 'change' | 'delete',
  id: string,
  what: string,
): Promise<SubmitResult> {
  const { title, commit } = libraryPull('community', action, id);
  const { url, reused } = await openOrUpdate(gh, {
    base: SUBMIT_BASE,
    branch: `data/${login}/${action}/${id}`,
    changes: [change],
    message: `${commit}\n\nAsked by @${login} with LayerBench.`,
    title,
    body: [
      `${what}, asked by @${login} with LayerBench.`,
      '',
      'Merging it changes the Library; the index workflow then lists the layouts again.',
    ].join('\n'),
  });
  return reused ? { status: 200, answer: { url, reused } } : { status: 201, answer: { url } };
}

const communityFile = (id: string) => `community/${id}.json`;
const text = (doc: unknown) => `${JSON.stringify(doc, null, 2)}\n`;

/** Wraps a GitHub conversation: what GitHub refused or could not be reached for is all it says. */
async function talking(go: () => Promise<SubmitResult>): Promise<SubmitResult> {
  try {
    return await go();
  } catch (e) {
    return e instanceof GitHubRefused
      ? { status: 502, answer: { error: 'GitHub refused the change' } }
      : { status: 502, answer: { error: 'GitHub could not be reached' } };
  }
}

/** A change anyone signed in proposes to a bundled or community layout, already checked. */
export function propose(
  gh: GitHub,
  target: Target,
  doc: unknown,
  checked: { name: string; author: string },
  login: string,
): Promise<SubmitResult> {
  const { id } = target;
  return talking(async () => {
    if (target.kind === 'bundled') {
      if (!BUNDLED_IDS.includes(id)) return notBundled(id);
      const limited = await tooMany(gh, login, `library/${login}/change/${id}`);
      if (limited) return limited;
      return requestPull(
        gh,
        { action: 'change', id, layout: doc, by: login },
        login,
        libraryPull('library', 'change', id),
        `Changes the bundled layout \`${id}\` to ${codeSpan(checked.name)} by ${codeSpan(checked.author)}`,
      );
    }
    if (!(await exists(gh, communityFile(id), SUBMIT_BASE))) {
      return refused(404, 'not found', `no community layout has the id "${id}"`);
    }
    const limited = await tooMany(gh, login, `data/${login}/change/${id}`);
    if (limited) return limited;
    return dataPull(
      gh,
      [communityFile(id), text(doc)],
      login,
      'change',
      id,
      `Changes \`${communityFile(id)}\` to ${codeSpan(checked.name)} by ${codeSpan(checked.author)}`,
    );
  });
}

/**
 * A maintainer's delete of a bundled or community layout. A bundled layout CI would keep is refused
 * here, so no pull request is opened that could never be merged.
 */
export function remove(gh: GitHub, target: Target, login: string): Promise<SubmitResult> {
  const { id } = target;
  return talking(async () => {
    if (target.kind === 'bundled') {
      if (!BUNDLED_IDS.includes(id)) return notBundled(id);
      const kept = keptInLibrary(id);
      if (kept) return refused(422, 'not accepted', `${id} stays in the Library: ${kept}`);
      return requestPull(
        gh,
        { action: 'delete', id, by: login },
        login,
        libraryPull('library', 'delete', id),
        `Deletes the bundled layout \`${id}\``,
      );
    }
    if (!(await exists(gh, communityFile(id), SUBMIT_BASE))) {
      return refused(404, 'not found', `no community layout has the id "${id}"`);
    }
    return dataPull(
      gh,
      [communityFile(id), null],
      login,
      'delete',
      id,
      `Deletes \`${communityFile(id)}\``,
    );
  });
}

/**
 * A custom or community layout bundled with the app, as a maintainer asks, already checked. The
 * request keeps the word it was asked in, as CI applies it with the code its branch is made from,
 * which is develop's. A page built before #402 asks with `promote`, which that code reads too.
 */
export function bundle(
  gh: GitHub,
  target: Target,
  doc: unknown,
  checked: { name: string; author: string },
  login: string,
  asked: 'bundle' | 'promote',
): Promise<SubmitResult> {
  const { id } = target;
  return talking(async () => {
    if (BUNDLED_IDS.includes(id)) {
      return refused(409, 'taken', `a bundled layout already has the id "${id}"`);
    }
    const inCommunity = await exists(gh, communityFile(id), SUBMIT_BASE);
    if (target.kind === 'custom' && inCommunity) {
      return refused(409, 'taken', `a community layout already has the id "${id}"`);
    }
    if (target.kind === 'community' && !inCommunity) {
      return refused(404, 'not found', `no community layout has the id "${id}"`);
    }
    const moved =
      target.kind === 'community'
        ? ` from the community; once released, CI deletes \`${communityFile(id)}\`, so the Library lists it once`
        : '';
    return requestPull(
      gh,
      { action: 'bundle', id, layout: doc, by: login },
      login,
      libraryPull('library', 'bundle', id),
      `Bundles ${codeSpan(checked.name)} by ${codeSpan(checked.author)} with the app as \`${id}\`${moved}`,
      asked,
    );
  });
}

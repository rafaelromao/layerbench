import { GOLDEN_LAYOUTS } from '../../golden/set.js';
import { DEFAULT_LAYOUT_ID } from '../bundled-ids.js';

/** What a request does to the Library: change a bundled layout, delete one, or bundle a layout. */
export type LibraryAction = 'change' | 'delete' | 'bundle';

/**
 * The action a request asks for, or null when there is none of that name. Bundling was called
 * `promote` until #402: an app open since before still asks for it by that name, and so does a pull
 * request opened before.
 */
export function libraryAction(asked: unknown): LibraryAction | null {
  if (asked === 'promote') return 'bundle';
  return asked === 'change' || asked === 'delete' || asked === 'bundle' ? asked : null;
}

/**
 * A change to the Library, as the sign-in server commits it to `.library/request.json` on a branch
 * of its own, for CI to apply there (`plan.ts`, `.github/workflows/library-edit.yml`): change a
 * bundled layout to the one given, delete one, or bundle a layout. A layout is as LayerBench saves
 * it; `by` is who asked. Kept apart from the planning, which reads files, so the sign-in server can
 * write one.
 */
export interface LibraryRequest {
  /** As it was asked: `libraryAction` reads it. */
  action: LibraryAction | 'promote';
  id: string;
  layout?: unknown;
  by?: string;
}

/**
 * Why the bundled layout `id` stays in the Library, or null when it may be deleted: the layout a
 * visit opens, and those the golden reports measure, are kept.
 */
export function keptInLibrary(id: string): string | null {
  if (id === DEFAULT_LAYOUT_ID) return 'it is the layout a visit opens';
  return (GOLDEN_LAYOUTS as readonly string[]).includes(id)
    ? 'the golden reports measure it'
    : null;
}

/** Why a Library request cannot be applied; nothing is written. */
export class LibraryRequestRefused extends Error {
  override name = 'LibraryRequestRefused';
}

/** Where the request file is, from the repository's root. */
export const LIBRARY_REQUEST = '.library/request.json';

/** The request file's text, as the sign-in server commits it. */
export function requestText(request: LibraryRequest): string {
  return `${JSON.stringify(request, null, 2)}\n`;
}

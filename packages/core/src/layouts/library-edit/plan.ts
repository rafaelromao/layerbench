import { GOLDEN_LAYOUTS } from '../../golden/set.js';
import { compileLayout } from '../../layout/compile.js';
import { isDocumentId } from '../../storage/ids.js';
import { documentLayout } from '../document-layouts.js';
import { pruneUnused, removeDef } from './code.js';
import {
  keptInLibrary,
  type LibraryAction,
  type LibraryRequest,
  LibraryRequestRefused,
  libraryAction,
} from './request.js';
import {
  landingAdd,
  landingRemove,
  landingRename,
  registerDocument,
  removeBuiltInId,
  unregisterDocument,
} from './rewrites.js';

export { LIBRARY_REQUEST, type LibraryRequest } from './request.js';

/** The files a request reads and writes, from the repository's root. */
export const LIBRARY_FILES = {
  classic: 'packages/core/src/layouts/classic.ts',
  small: 'packages/core/src/layouts/small.ts',
  builtInIds: 'packages/core/src/layouts/bundled-ids.ts',
  documents: 'packages/core/src/layouts/documents.ts',
  landing: 'docs/site/index.html',
  document: (id: string) => `packages/core/src/layouts/documents/${id}.json`,
  golden: (id: string) => `packages/core/golden/layouts/${id}.json`,
} as const;

const DEF_LISTS = [
  [LIBRARY_FILES.classic, 'CLASSIC_DEFS'],
  [LIBRARY_FILES.small, 'SMALL_DEFS'],
] as const;

/** What a request changes: the files to write, by path, and those to delete. */
export interface LibraryWrites {
  write: Record<string, string>;
  remove: string[];
}

/** The layout a request carries, checked as a bundled document is; or a refusal. */
function checkedLayout(request: LibraryRequest, action: LibraryAction) {
  if (request.layout === undefined) throw new LibraryRequestRefused(`no layout to ${action}`);
  try {
    const layout = documentLayout(request.id, request.layout);
    compileLayout(layout);
    return layout;
  } catch (e) {
    throw new LibraryRequestRefused(e instanceof Error ? e.message : String(e));
  }
}

/**
 * What a request writes to the repository's files, worked out whole before anything is
 * written, so a refusal writes nothing. `files` are the texts of `LIBRARY_FILES` and of the
 * documents there are, by path; `bundled` the layouts the Library has now.
 */
export function planRequest(
  request: LibraryRequest,
  files: Readonly<Record<string, string | undefined>>,
  bundled: readonly { id: string; name: string }[],
): LibraryWrites {
  const { id } = request;
  const action = libraryAction(request.action);
  if (action === null) throw new LibraryRequestRefused('the Library has no such action');
  if (!isDocumentId(id)) throw new LibraryRequestRefused('no layout could have that id');
  const isBundled = bundled.some((l) => l.id === id);
  if (action === 'bundle' && isBundled) throw new LibraryRequestRefused(`${id} is bundled already`);
  if (action !== 'bundle' && !isBundled) throw new LibraryRequestRefused(`${id} is not bundled`);
  const kept = action === 'delete' ? keptInLibrary(id) : null;
  if (kept) throw new LibraryRequestRefused(`${id} stays in the Library: ${kept}`);
  const layout = action === 'delete' ? undefined : checkedLayout(request, action);
  if (layout && bundled.some((l) => l.id !== id && l.name === layout.name)) {
    throw new LibraryRequestRefused(`another bundled layout is called ${layout.name}`);
  }

  const text = (path: string) => {
    const t = files[path];
    if (t === undefined) throw new LibraryRequestRefused(`${path} was not read`);
    return t;
  };
  const write: Record<string, string> = {};
  const remove: string[] = [];
  const rewrite = (path: string, change: (t: string) => string) => {
    write[path] = change(write[path] ?? text(path));
  };
  const writeDocument = () => {
    write[LIBRARY_FILES.document(id)] = `${JSON.stringify(request.layout, null, 2)}\n`;
  };

  const inCode = text(LIBRARY_FILES.builtInIds).includes(`  '${id}',\n`);
  const isDocument = files[LIBRARY_FILES.document(id)] !== undefined;
  if (action !== 'bundle' && inCode === isDocument) {
    throw new LibraryRequestRefused(`${id} is not written once, in code or as a document`);
  }

  if (action !== 'bundle' && inCode) {
    const holding = DEF_LISTS.filter(([path]) => text(path).includes(`\n    id: '${id}',\n`));
    if (holding.length !== 1)
      throw new LibraryRequestRefused(`${id} is defined in ${holding.length} files`);
    const [[path, list]] = holding;
    rewrite(path, (t) => pruneUnused(removeDef(t, list, id)));
    rewrite(LIBRARY_FILES.builtInIds, (t) => removeBuiltInId(t, id));
    if (!(GOLDEN_LAYOUTS as readonly string[]).includes(id)) remove.push(LIBRARY_FILES.golden(id));
  }
  if (action === 'delete') {
    if (isDocument) {
      remove.push(LIBRARY_FILES.document(id));
      rewrite(LIBRARY_FILES.documents, (t) => unregisterDocument(t, id));
    }
    rewrite(LIBRARY_FILES.landing, (t) => landingRemove(t, id));
  } else if (layout) {
    writeDocument();
    if (!isDocument) rewrite(LIBRARY_FILES.documents, (t) => registerDocument(t, id));
    rewrite(LIBRARY_FILES.landing, (t) =>
      action === 'bundle'
        ? landingAdd(t, { id, name: layout.name, author: layout.author })
        : landingRename(t, { id, name: layout.name }),
    );
  }
  // A file the request left as it was is not written.
  for (const [path, t] of Object.entries(write)) if (files[path] === t) delete write[path];
  return { write, remove };
}

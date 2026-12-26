import {
  freeId,
  freeName,
  idForName,
  type JsonObject,
  type Layout,
  NameTakenError,
  nameTaken,
  type StorageAdapter,
  sameName,
  toCanonicalJson,
} from '@layerbench/core';
import { customId } from './ref.js';

/** How a save goes where another custom layout has the name: `overwrite` is that layout's id. */
export interface SaveOptions {
  overwrite?: string;
}

/**
 * The id a layout called `name` is stored under, among the custom layouts there are: for one not
 * stored yet (`storedId` null) a free id from its name; for one stored, its own while that still
 * matches the name, and once renamed a free one from the new name. Where another has the name this
 * throws `NameTakenError`, naming that one. `overwrite`, the id of the one chosen to store over, is
 * taken as given, unless the layout there goes by another name by now. `reserved` are ids no layout
 * has that are not free either (`reservedIds`).
 */
export function idToStoreAt(
  entries: readonly { id: string; name: string }[],
  name: string,
  storedId: string | null,
  overwrite: string | undefined,
  reserved: readonly string[] = [],
): string {
  // One renamed since it was offered to overwrite is not overwritten: the name is asked about anew.
  const target = entries.find((e) => e.id === overwrite);
  if (overwrite !== undefined && !(target && !sameName(target.name, name))) return overwrite;
  const taken = nameTaken(entries, name, storedId);
  if (taken) throw new NameTakenError(taken);
  const ids = new Set([...entries.map((e) => e.id), ...reserved]);
  return storedId === null ? freeId(name, ids) : idForName(name, storedId, ids);
}

/**
 * The ids of custom layouts that variants are of, whether those layouts are here still or not: a
 * layout given the id of one since gone would take up the variants left of it. None where the variants
 * cannot be listed, which is no reason not to save a layout.
 */
export async function reservedIds(storage: StorageAdapter): Promise<string[]> {
  const variants = await storage.list('variants').catch(() => []);
  return variants.flatMap((v) => customId(v.base ?? '') ?? []);
}

/**
 * Store a layout as a custom layout of its own, under a free id from its name: a card another layout
 * has the id of is never overwritten. The one way a layout becomes a new custom layout, whether it
 * comes from New layout, an import or Save in Analyze; the id is only for links, and the layout is
 * known by its name. So no second layout of a name is made: where one has it already, this throws
 * `NameTakenError` naming that one, and nothing is written, unless `overwrite` is its id, when the
 * layout is stored there in its place. `onAttempt` hears the id and the document before anything is
 * written: a save that falls over may still have been written here, and whoever tries again needs
 * to know where, and to tell that document from one that is someone else's.
 */
export async function saveNewLayout(
  storage: StorageAdapter,
  layout: Layout,
  message: string,
  onAttempt: (id: string, doc: JsonObject) => void = () => {},
  { overwrite }: SaveOptions = {},
): Promise<{ id: string; sha: string }> {
  const [entries, reserved] = await Promise.all([storage.list('layouts'), reservedIds(storage)]);
  const id = idToStoreAt(entries, layout.name, null, overwrite, reserved);
  const doc = toCanonicalJson({ ...layout, id });
  onAttempt(id, doc);
  const written = await storage.put('layouts', id, doc, {
    message,
    // The user chose to replace this layout, which is not the same as a new one's id colliding with it.
    ...(overwrite !== undefined && id === overwrite && { overwriting: true }),
  });
  return { id, sha: written.sha };
}

/** Keys in order and nothing else, so two documents read alike however each was stored. */
function stable(value: unknown): string {
  return JSON.stringify(value, (_key, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );
}

/**
 * Whether two documents say the same, whichever order their keys came in: how a save tried again
 * knows the layout it wrote. A field that is `undefined` is one the document does not have, as JSON
 * has it; the sync's `sameStored` (`storage/same-stored.ts`) takes it for `null`. Where two keys
 * sort as one in a language, their order counts here, which it does not there.
 */
export function sameDocument(a: JsonObject, b: JsonObject): boolean {
  return stable(a) === stable(b);
}

/**
 * The name a copy of `name` is offered under: "<name> copy", numbered ("<name> copy 2", …) while a
 * layout, bundled or custom, already goes by it. Names are compared as a person reads them, so
 * capitals and the spaces around a name do not make two of them.
 */
export function freeCopyName(name: string, taken: Iterable<string>): string {
  return freeName(`${name.trim()} copy`, taken);
}

/**
 * A way to save new layouts that remembers its last failed save. With gists as well as the
 * browser, a save can fail after the browser has written the layout; saving the same layout again,
 * from a dialog still open or one opened afresh, then takes over that document rather than make a
 * second beside it. Only a document that is exactly what was written, and exactly what is being
 * saved now, is taken over: anything else there is someone else's, and a free id is taken.
 */
export function retryingSaver(): (
  storage: StorageAdapter,
  layout: Layout,
  message: string,
  opts?: SaveOptions,
) => Promise<{ id: string }> {
  let attempted: { id: string; doc: JsonObject } | null = null;
  return async (storage, layout, message, opts = {}) => {
    // Overwriting another layout is a save of its own, not a try again of the one that failed.
    if (attempted && (opts.overwrite === undefined || opts.overwrite === attempted.id)) {
      const { id, doc } = attempted;
      const there = await storage.get('layouts', id).catch(() => null);
      if (
        there &&
        sameDocument(there.doc, doc) &&
        sameDocument(toCanonicalJson({ ...layout, id }), doc)
      ) {
        await storage.put('layouts', id, doc, { message });
        attempted = null;
        return { id };
      }
    }
    const saved = await saveNewLayout(
      storage,
      layout,
      message,
      (id, doc) => {
        attempted = { id, doc };
      },
      opts,
    );
    attempted = null;
    return saved;
  };
}

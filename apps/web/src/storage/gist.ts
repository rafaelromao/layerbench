import {
  assertDocumentId,
  COLLECTIONS,
  type Collection,
  type Deletion,
  type IndexEntry,
  indexSummary,
  isDocumentId,
  type JsonObject,
  NameTakenError,
  nameTaken,
  type PutOptions,
  type StorageAdapter,
  StorageConflictError,
  type StorageMeta,
} from '@layerbench/core';
import { API, type GitHubAccess, gitHubFetch, OTHER_SITE } from './github-api.js';
import { sha1Hex } from './indexeddb.js';

/** Staging's gists are named apart: neither site finds, reads or writes the other's. */
const APP = OTHER_SITE ? 'LayerBench staging' : 'LayerBench';
const PREFIX = OTHER_SITE ? 'staging.' : '';

const DESCRIPTIONS: Record<Collection, string> = {
  layouts: `${APP}: saved layouts`,
  variants: `${APP}: layout variants`,
  rulesets: `${APP}: saved rule sets`,
  corpora: `${APP}: saved corpora`,
  proposals: `${APP}: proposed changes`,
};

/**
 * A gist holds no directories, so the collection becomes a prefix. Ids never contain a dot and
 * `index` is not an id, so a document's file cannot be mistaken for the index or for another
 * collection's file. The index file is also how the gist is recognised among the user's others.
 */
export const indexFile = (collection: Collection) => `${PREFIX}${collection}.index.json`;
export const documentFile = (collection: Collection, id: string) =>
  `${PREFIX}${collection}.${id}.json`;
/**
 * What was deleted from the collection, so that another browser holding a copy deletes it too. Its
 * name has a dot that no id can have, so it is not mistaken for a document's file either.
 */
export const deletedFile = (collection: Collection) => `${PREFIX}${collection}.deleted.index.json`;

/**
 * The most deletions kept, the latest: a browser that has not synced for longer than these last keeps
 * its copies of the older ones, which the status then lists as missing from the account.
 */
export const MAX_DELETIONS = 500;

/**
 * A document's version: the hash of the text it is saved as, as the browser's store hashes it. A file
 * whose text is the same document written another way (spacing, say, from a hand edit or another
 * tool) has the same version, so it is not taken for a change.
 */
async function versionOf(text: string): Promise<string> {
  try {
    return await sha1Hex(JSON.stringify(JSON.parse(text)));
  } catch {
    return sha1Hex(text);
  }
}

function isIndexEntry(value: unknown): value is IndexEntry {
  if (!value || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    isDocumentId(o.id) &&
    typeof o.name === 'string' &&
    typeof o.updatedAt === 'string'
  );
}

/** The rows of an index file that are what an index row should be; anything else is dropped. */
function readIndex(text: string): IndexEntry[] {
  try {
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed) ? parsed.filter(isIndexEntry) : [];
  } catch {
    return [];
  }
}

function isDeletion(value: unknown): value is Deletion {
  if (!value || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    isDocumentId(o.id) &&
    typeof o.sha === 'string' &&
    typeof o.deletedAt === 'string'
  );
}

/** The well-formed rows of a deletions file; anything else is dropped, and a file that is not one is none. */
function readDeletions(text: string | null): Deletion[] {
  if (text === null) return [];
  try {
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed) ? parsed.filter(isDeletion) : [];
  } catch {
    return [];
  }
}

/** Listing every gist of someone with thousands of them would never end; this is plenty. */
const MAX_LIST_PAGES = 30;

interface GistFile {
  content?: string;
  truncated?: boolean;
}

interface Gist {
  id: string;
  files: Record<string, GistFile | null | undefined>;
}

/** Where the id of each collection's gist is remembered between visits. */
export interface GistIds {
  get(collection: Collection): string | undefined;
  set(collection: Collection, id: string | undefined): void;
}

function isGist(value: unknown): value is Gist {
  if (!value || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  return typeof o.id === 'string' && !!o.files && typeof o.files === 'object';
}

/**
 * Documents in secret gists of the signed-in user, one gist per collection, each holding its
 * documents and an index. A save writes the document and the index in one revision.
 *
 * Secret gists are unlisted, not private: anyone with a gist's address can read it.
 */
export class GistAdapter implements StorageAdapter {
  readonly id = 'gist';
  private readonly cache = new Map<string, { gist: Gist; etag: string | null }>();
  /** The look through the user's gists, shared by everything that asks while it is out. */
  private searching: Promise<void> | null = null;
  /**
   * One write at a time. A write reads the gist and then edits it whole, so two at once each edit
   * what the other has not landed in: one drops the other's row from the index, or, with no gist
   * yet, both make one.
   */
  private turn: Promise<unknown> = Promise.resolve();

  private exclusive<T>(work: () => Promise<T>): Promise<T> {
    const run = this.turn.then(work, work);
    this.turn = run.catch(() => {});
    return run;
  }

  constructor(
    private readonly access: GitHubAccess,
    private readonly ids: GistIds,
  ) {}

  /**
   * Look through the user's gists once for any of ours that are not remembered yet. Whoever asks
   * while it is out waits for it, rather than finding no gist and starting a second one; a look
   * that failed is made again by the next ask.
   */
  private search(): Promise<void> {
    this.searching ??= this.scan().catch((e: unknown) => {
      this.searching = null;
      throw e;
    });
    return this.searching;
  }

  private async scan(): Promise<void> {
    for (let page = 1; page <= MAX_LIST_PAGES; page++) {
      const res = await gitHubFetch(this.access, `${API}/gists?per_page=100&page=${page}`);
      if (!res.ok) throw new Error(`GitHub responded ${res.status}`);
      const gists: unknown = await res.json();
      if (!Array.isArray(gists)) throw new Error('GitHub returned something other than gists');
      for (const gist of gists) {
        if (!isGist(gist)) continue;
        for (const collection of COLLECTIONS) {
          if (!this.ids.get(collection) && indexFile(collection) in gist.files) {
            this.ids.set(collection, gist.id);
          }
        }
      }
      if (gists.length < 100) return;
    }
  }

  private async gistId(collection: Collection): Promise<string | undefined> {
    if (!this.ids.get(collection)) await this.search();
    return this.ids.get(collection);
  }

  /** The collection's gist, revalidated against its entity tag; none until the first save. */
  private async read(collection: Collection, retried = false): Promise<Gist | null> {
    const id = await this.gistId(collection);
    if (!id) return null;
    const cached = this.cache.get(id);
    const res = await gitHubFetch(this.access, `${API}/gists/${encodeURIComponent(id)}`, {
      headers: cached?.etag ? { 'If-None-Match': cached.etag } : {},
    });
    if (res.status === 304 && cached) return cached.gist;
    if (res.status === 404) {
      // Deleted on GitHub: forget it, and look once for another before starting afresh.
      this.cache.delete(id);
      this.ids.set(collection, undefined);
      if (retried) return null;
      this.searching = null;
      return this.read(collection, true);
    }
    if (!res.ok) throw new Error(`GitHub responded ${res.status}`);
    const gist: unknown = await res.json();
    if (!isGist(gist)) throw new Error('GitHub returned something other than a gist');
    this.cache.set(id, { gist, etag: res.headers.get('etag') });
    return gist;
  }

  /** A file's text. A truncated one is over a megabyte, which no custom document reaches. */
  private static content(gist: Gist, name: string): string | null {
    const file = gist.files[name];
    if (!file) return null;
    if (file.truncated || typeof file.content !== 'string') {
      throw new Error(`${name} is too large to read from a gist`);
    }
    return file.content;
  }

  /** The deletions a gist records; one too large to read records none it can be held to. */
  private static deletions(gist: Gist | null, collection: Collection): Deletion[] {
    if (!gist) return [];
    try {
      return readDeletions(GistAdapter.content(gist, deletedFile(collection)));
    } catch {
      return [];
    }
  }

  private async write(
    collection: Collection,
    gist: Gist | null,
    files: Record<string, { content: string } | null>,
  ): Promise<void> {
    let res: Response;
    try {
      res = gist
        ? await gitHubFetch(this.access, `${API}/gists/${encodeURIComponent(gist.id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ files }),
          })
        : await gitHubFetch(this.access, `${API}/gists`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ description: DESCRIPTIONS[collection], public: false, files }),
          });
    } catch (e) {
      // A gist made for the first time may have been made though the answer never came: the next
      // look finds it by its index file, rather than starting a second one.
      if (!gist) this.searching = null;
      throw e;
    }

    if (gist) this.cache.delete(gist.id);
    if (res.status === 404 && gist) this.ids.set(collection, undefined);
    if (!res.ok) {
      if (!gist) this.searching = null;
      throw new Error(`GitHub responded ${res.status}`);
    }
    const written: unknown = await res.json();
    if (!isGist(written)) throw new Error('GitHub returned something other than a gist');
    this.ids.set(collection, written.id);
  }

  async list(collection: Collection): Promise<IndexEntry[]> {
    const gist = await this.read(collection);
    const index = gist ? GistAdapter.content(gist, indexFile(collection)) : null;
    return index ? readIndex(index) : [];
  }

  async get(
    collection: Collection,
    id: string,
  ): Promise<{ doc: JsonObject; meta: StorageMeta } | null> {
    assertDocumentId(id);
    const gist = await this.read(collection);
    const path = documentFile(collection, id);
    const content = gist ? GistAdapter.content(gist, path) : null;
    if (content === null) return null;
    return {
      doc: JSON.parse(content) as JsonObject,
      meta: { sha: await versionOf(content), path },
    };
  }

  async deleted(collection: Collection): Promise<Deletion[]> {
    return GistAdapter.deletions(await this.read(collection), collection);
  }

  /**
   * A gist takes no conditional writes, so the expected version is checked against a fresh read
   * just before writing; the window left is the length of one request. Commit messages have no
   * place in a gist and are not kept.
   */
  async put(
    collection: Collection,
    id: string,
    doc: JsonObject,
    opts: PutOptions = {},
  ): Promise<StorageMeta> {
    assertDocumentId(id);
    return this.exclusive(() => this.putNow(collection, id, doc, opts));
  }

  private async putNow(
    collection: Collection,
    id: string,
    doc: JsonObject,
    opts: PutOptions,
  ): Promise<StorageMeta> {
    const path = documentFile(collection, id);
    const content = JSON.stringify(doc);
    const gist = await this.read(collection);

    const current = gist ? GistAdapter.content(gist, path) : null;
    if (opts.expectedSha !== undefined && current !== null) {
      // Expected to be absent, or expected at another version.
      if (opts.expectedSha === null || (await versionOf(current)) !== opts.expectedSha) {
        throw new StorageConflictError();
      }
    }

    const index = gist ? GistAdapter.content(gist, indexFile(collection)) : null;
    const rows = index ? readIndex(index) : [];
    const entry = indexSummary(collection, id, doc);
    // Never a second custom layout of a name, whoever asks: the caller overwrites the one there.
    const taken = collection === 'layouts' ? nameTaken(rows, entry.name, id, opts.replacing) : null;
    if (taken) throw new NameTakenError(taken);
    const next = rows.filter((e) => e.id !== id);
    next.push(entry);
    next.sort((a, b) => a.name.localeCompare(b.name));
    // Saved again, it is not deleted: no browser that holds a copy deletes it for an older delete.
    const deletions = GistAdapter.deletions(gist, collection);
    const undeleted = deletions.filter((d) => d.id !== id);

    await this.write(collection, gist, {
      [path]: { content },
      [indexFile(collection)]: { content: JSON.stringify(next) },
      ...(undeleted.length !== deletions.length && {
        [deletedFile(collection)]: { content: JSON.stringify(undeleted) },
      }),
    });
    return { sha: await sha1Hex(content), path };
  }

  /**
   * `expectedSha`, checked against a fresh read as a save's is: another version is a conflict, and
   * nothing is deleted, nor recorded as deleted for other browsers to follow.
   */
  async delete(
    collection: Collection,
    id: string,
    opts: { message?: string; expectedSha?: string } = {},
  ): Promise<void> {
    assertDocumentId(id);
    return this.exclusive(() => this.deleteNow(collection, id, opts.expectedSha));
  }

  private async deleteNow(collection: Collection, id: string, expectedSha?: string): Promise<void> {
    const path = documentFile(collection, id);
    const gist = await this.read(collection);
    if (!gist) return;

    const index = GistAdapter.content(gist, indexFile(collection));
    const next = (index ? readIndex(index) : []).filter((e) => e.id !== id);
    // Recorded, with the version deleted, in the same revision, so every other browser that holds a
    // copy deletes it too; only one that was there is, as no version of it is known otherwise, nor
    // of one too large to read, which is deleted all the same.
    let current: string | null = null;
    try {
      current = gist.files[path] ? GistAdapter.content(gist, path) : null;
    } catch {
      current = null;
    }
    // Saved since the version the caller decided on: that save is not deleted unseen.
    if (
      expectedSha !== undefined &&
      current !== null &&
      (await versionOf(current)) !== expectedSha
    ) {
      throw new StorageConflictError();
    }
    const recorded =
      current === null
        ? null
        : [
            { id, sha: await versionOf(current), deletedAt: new Date().toISOString() },
            ...GistAdapter.deletions(gist, collection).filter((d) => d.id !== id),
          ].slice(0, MAX_DELETIONS);
    // A file named in an edit with nothing in it is deleted, so only a file that exists is named.
    await this.write(collection, gist, {
      ...(gist.files[path] ? { [path]: null } : {}),
      [indexFile(collection)]: { content: JSON.stringify(next) },
      ...(recorded && { [deletedFile(collection)]: { content: JSON.stringify(recorded) } }),
    });
  }
}

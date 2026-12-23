import {
  type Collection,
  type JsonObject,
  type Layout,
  messageOf,
  type RenumberedRule,
  type RuleSet,
  readSavedRuleSet,
  type StorageAdapter,
  safeParseLayout,
} from '@layerbench/core';
import { readProposal } from '../proposals/proposals.js';
import { parseVariant, type Variant } from '../variants/variants.js';

/** What a custom document of each collection is read as. A text is handed to the engine as it is. */
export type CustomDoc<C extends Collection> = C extends 'layouts'
  ? Layout
  : C extends 'variants'
    ? Variant
    : C extends 'rulesets'
      ? RuleSet
      : JsonObject;

/**
 * A custom document read: there and readable, not saved here, there but not readable, or there and
 * of its collection's shape but refused for what it says. A faulty one is never used as it is: it is
 * `written` to be opened and fixed (a rule set, in Rules).
 */
export type CustomRead<T> =
  /**
   * `sha`: the version that was read, which an edit of it is made on. `renumbered`: the rules of a
   * rule set that were given an id of their own as it was read; what is saved still has the old ones.
   */
  | { status: 'read'; doc: T; sha?: string; renumbered?: RenumberedRule[] }
  | { status: 'missing' }
  | { status: 'unreadable'; why: string; unreachable?: true }
  | { status: 'faulty'; written: T; why: string; sha?: string; renumbered?: RenumberedRule[] };

export type CustomFailure = Exclude<CustomRead<unknown>, { status: 'read' }>;

function parse(
  collection: Collection,
  doc: JsonObject,
): ({ ok: true; doc: unknown } | { ok: false; error: string; written?: unknown }) & {
  renumbered?: RenumberedRule[];
} {
  switch (collection) {
    case 'layouts': {
      const parsed = safeParseLayout(doc);
      return parsed.ok ? { ok: true, doc: parsed.layout } : parsed;
    }
    case 'variants': {
      const parsed = parseVariant(doc);
      return parsed.ok ? { ok: true, doc: parsed.variant } : parsed;
    }
    case 'rulesets': {
      const parsed = readSavedRuleSet(doc);
      const { renumbered } = parsed;
      const told = renumbered && { renumbered };
      if (parsed.ok) return { ok: true, doc: parsed.ruleSet, ...told };
      const { error, written } = parsed;
      return { ok: false, error, ...(written && { written }), ...told };
    }
    case 'corpora':
      return { ok: true, doc };
    case 'proposals':
      return readProposal(doc) ? { ok: true, doc } : { ok: false, error: 'not a proposed change' };
  }
}

/**
 * Read the custom document `id` of a collection. It never fails: storage that cannot be read, or a
 * document that is not one of its collection, is unreadable, one storage does not hold is missing,
 * and one of its collection's shape that says what would be reported wrongly is faulty. Nothing
 * stands in for any of them.
 */
export async function readCustom<C extends Collection>(
  storage: StorageAdapter,
  collection: C,
  id: string,
): Promise<CustomRead<CustomDoc<C>>> {
  let stored: Awaited<ReturnType<StorageAdapter['get']>>;
  try {
    stored = await storage.get(collection, id);
  } catch (e) {
    return {
      status: 'unreadable',
      why: messageOf(e),
      unreachable: true,
    };
  }
  if (!stored) return { status: 'missing' };
  let parsed: ReturnType<typeof parse>;
  try {
    parsed = parse(collection, stored.doc);
  } catch (e) {
    // A document reading which throws is one that cannot be read, not a failure of the read.
    return { status: 'unreadable', why: messageOf(e) };
  }
  const { sha } = stored.meta;
  const told = parsed.renumbered && { renumbered: parsed.renumbered };
  if (parsed.ok) return { status: 'read', doc: parsed.doc as CustomDoc<C>, sha, ...told };
  return parsed.written === undefined
    ? { status: 'unreadable', why: parsed.error }
    : {
        status: 'faulty',
        written: parsed.written as CustomDoc<C>,
        why: parsed.error,
        sha,
        ...told,
      };
}

const NOUN: Record<Collection, string> = {
  layouts: 'layout',
  variants: 'variant',
  rulesets: 'rule set',
  corpora: 'text',
  proposals: 'proposed change',
};

/** Where a faulty document of a collection is opened to be fixed: only rule sets are read so. */
const FIXED_IN: Partial<Record<Collection, string>> = { rulesets: 'Rules' };

/** What to tell someone a custom document did not open: the same words for every collection. */
export function customError(collection: Collection, id: string, failure: CustomFailure): string {
  const what = `${NOUN[collection]} ${id}`;
  if (failure.status === 'missing') return `${what} is not saved here`;
  if (failure.status === 'faulty') {
    const where = FIXED_IN[collection];
    return `${what} needs fixing${where ? ` in ${where}` : ''} before it is used: ${failure.why}`;
  }
  return `${what} cannot be read: ${failure.why}`;
}

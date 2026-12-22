import { SYNCING, type Syncing } from '../storage/syncing.js';
import { MemoryStorage } from './memory-storage.js';

/** A sync with nothing to do: signed in, every listing whole, nothing unsent, every choice kept. */
const IDLE: Syncing = {
  reachesRemote: true,
  listedWhole: () => true,
  unsentToAccount: () => false,
  holds: async (keys) => new Set(keys),
  copyOne: async () => 'absent',
  deleteHere: async (collection, id) => [`${collection}/${id}`],
  audit: async () => ({ equal: 0, adopted: 0, marked: 0, lacking: 0, missing: [] }),
  copyUp: async () => ({ copied: 0, current: 0, conflicts: [], taken: 0, failed: [], removed: [] }),
  followDeletions: async () => [],
  keepMine: async () => 'kept',
  keepTheirs: async () => 'kept',
};

/**
 * A sync for a test, answering as `answers` says and otherwise as one with nothing to do. A
 * getter in `answers` is read once, here.
 */
export function fakeSync(answers: Partial<Syncing> = {}): Syncing {
  return { ...IDLE, ...answers };
}

/**
 * A store in memory that says it syncs, as `sync` does: what a test passes where the app has a
 * composite storage.
 */
export function syncingStorage(
  sync: Syncing,
  id = 'syncing',
): MemoryStorage & { readonly [SYNCING]: Syncing } {
  return Object.assign(new MemoryStorage(id), { [SYNCING]: sync });
}

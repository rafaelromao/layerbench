import type { StorageAdapter } from '@layerbench/core';
import { MemoryStorage } from './memory-storage.js';

/**
 * A store that writes what is asked of it into `log`, in order, beside whatever else a test logs
 * there: `get`, `put` and `delete`, each with its collection and id. `fail` makes the next calls of
 * one operation throw, as a store that cannot be reached does, `times` of them (all, by default).
 */
export function loggedStorage(
  log: string[],
  storage: StorageAdapter = new MemoryStorage(),
): StorageAdapter & { fail: (op: 'get' | 'put' | 'delete', times?: number) => void } {
  const failing = new Map<string, number>();
  const logged = new Set(['get', 'put', 'delete']);
  const proxy = new Proxy(storage, {
    get(target, prop) {
      if (prop === 'fail') {
        return (op: string, times = Number.POSITIVE_INFINITY) => failing.set(op, times);
      }
      const member = Reflect.get(target, prop);
      if (typeof member !== 'function') return member;
      if (typeof prop === 'string' && logged.has(prop)) {
        return async (collection: string, id: string, ...rest: unknown[]) => {
          log.push(`${prop} ${collection}/${id}`);
          const left = failing.get(prop) ?? 0;
          if (left > 0) {
            failing.set(prop, left - 1);
            throw new Error(`${prop} failed`);
          }
          return (member as (...args: unknown[]) => unknown).call(target, collection, id, ...rest);
        };
      }
      return member.bind(target);
    },
  });
  return proxy as StorageAdapter & {
    fail: (op: 'get' | 'put' | 'delete', times?: number) => void;
  };
}

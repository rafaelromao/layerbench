import { CompositeStorage } from '../storage/composite.js';
import { memoryMarks } from './memory-marks.js';
import { MemoryStorage } from './memory-storage.js';

/** Two browsers signed in to one account, and what each stores with, as the app does it. */
export function twoBrowsers() {
  const account = new MemoryStorage('github');
  const browser = () => {
    const local = new MemoryStorage();
    const marks = memoryMarks();
    return {
      local,
      marks,
      storage: new CompositeStorage(local, account, marks),
      /** The same browser with no connection: what it saves waits. */
      offline: new CompositeStorage(local, null, marks),
    };
  };
  return { account, laptop: browser(), phone: browser() };
}

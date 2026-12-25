import { create } from 'zustand';

/**
 * The part of a name the Library lists by. It holds for the visit, through the other views and back,
 * and not past it, unlike the rest of Rank and filter: a search left on would open the Library days
 * later with most of its layouts missing.
 */
export const useLibraryName = create<{ name: string; setName: (name: string) => void }>()(
  (set) => ({ name: '', setName: (name) => set({ name }) }),
);

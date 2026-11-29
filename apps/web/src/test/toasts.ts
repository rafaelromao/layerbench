import { waitFor } from '@testing-library/react';
import { expect, onTestFinished, vi } from 'vitest';
import { toast } from '../state/toasts.js';

/**
 * What the app tells in an info toast, from the call on: start it before the action that tells it.
 * A toast lives six seconds of real time, which a loaded runner can outlast between finding it on
 * screen and looking at it, so what it said is what `toast.info` was called with. The toast is
 * still pushed and drawn as ever.
 */
export function watchToasts() {
  const info = vi.spyOn(toast, 'info');
  onTestFinished(() => info.mockRestore());
  return {
    /** Waits until an info toast says `text`. */
    told: (text: string) => waitFor(() => expect(info).toHaveBeenCalledWith(text)),
  };
}

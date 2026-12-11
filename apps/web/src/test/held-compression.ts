import { vi } from 'vitest';

/**
 * Hold the next compression a page makes (a draft or a link of an edited layout being written): it
 * starts, and finishes only once `release()` is called, so a test can act while a link is still
 * being made. Undone by `vi.unstubAllGlobals()`.
 */
export function holdNextCompression() {
  const NativeCompressionStream = globalThis.CompressionStream;
  let signalStarted = () => {};
  let release = () => {};
  let signalFinished = () => {};
  const started = new Promise<void>((resolve) => {
    signalStarted = resolve;
  });
  const mayFinish = new Promise<void>((resolve) => {
    release = resolve;
  });
  const finished = new Promise<void>((resolve) => {
    signalFinished = resolve;
  });
  let held = false;

  class HeldCompressionStream {
    readonly readable: ReadableStream<Uint8Array>;
    readonly writable: WritableStream<BufferSource>;

    constructor(format: CompressionFormat) {
      const stream = new NativeCompressionStream(format);
      const writer = stream.writable.getWriter();
      this.readable = stream.readable;
      this.writable = new WritableStream({
        async write(chunk) {
          if (!held) {
            held = true;
            signalStarted();
            await mayFinish;
          }
          await writer.write(chunk);
        },
        async close() {
          await writer.close();
          signalFinished();
        },
        abort(reason) {
          return writer.abort(reason);
        },
      });
    }
  }

  vi.stubGlobal('CompressionStream', HeldCompressionStream as unknown as typeof CompressionStream);
  return { started, release, finished };
}

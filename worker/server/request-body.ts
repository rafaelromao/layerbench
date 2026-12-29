/**
 * A request's body, read no further than `maxBytes`: null once it is longer, whatever its
 * `Content-Length` says, the rest left unread. A stated length over the limit is refused before
 * anything is read. A request without a body has no bytes. A body that breaks while it is read
 * fails the read, for the caller to answer as it always has. The bytes are the caller's to decode.
 *
 * The sign-in routes (`github-auth.ts`) and the sharing routes (`worker/sharing.ts`) read a
 * request through this, and nothing else does.
 */
export async function readBody(request: Request, maxBytes: number): Promise<Uint8Array | null> {
  if (Number(request.headers.get('Content-Length')) > maxBytes) return null;
  if (!request.body) return new Uint8Array(0);

  const reader = request.body.getReader();
  const buffer = new Uint8Array(maxBytes);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return buffer.subarray(0, size);
      if (size + value.byteLength > maxBytes) {
        await reader.cancel();
        return null;
      }
      buffer.set(value, size);
      size += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
}

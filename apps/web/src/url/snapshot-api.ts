export type PublishOutcome =
  | { kind: 'created'; id: string }
  | {
      kind:
        | 'sign-in'
        | 'account-quota'
        | 'daily-limit'
        | 'rate-limited'
        | 'blocked'
        | 'rejected'
        | 'unavailable';
    };

/** A caller retains the same target and key for retries after an ambiguous response. */
export async function publishSnapshot(
  origin: string,
  session: string,
  target: string,
  idempotencyKey: string,
  fetcher: typeof fetch = fetch,
): Promise<PublishOutcome> {
  try {
    const response = await fetcher(`${origin}/api/share`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ session, target, idempotencyKey }),
    });
    if (!response.headers.get('Content-Type')?.includes('application/json'))
      return { kind: 'unavailable' };
    const body: unknown = await response.json();
    if (!body || typeof body !== 'object') return { kind: 'unavailable' };
    if (
      response.ok &&
      'id' in body &&
      typeof body.id === 'string' &&
      /^[A-Za-z0-9]{6}$/.test(body.id)
    )
      return { kind: 'created', id: body.id };
    if (response.status === 401) return { kind: 'sign-in' };
    if ('error' in body) {
      if (response.status === 429 && body.error === 'account-quota')
        return { kind: 'account-quota' };
      if (response.status === 429 && body.error === 'daily-limit') return { kind: 'daily-limit' };
      if (response.status === 429 && body.error === 'rate-limited') return { kind: 'rate-limited' };
      if (response.status === 503 && body.error === 'blocked') return { kind: 'blocked' };
    }
    if ([400, 403, 409].includes(response.status)) return { kind: 'rejected' };
  } catch {
    // A timeout or a non-JSON response is not evidence that publication failed.
  }
  return { kind: 'unavailable' };
}

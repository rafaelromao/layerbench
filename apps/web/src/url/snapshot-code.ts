/** Read the raw homepage query without losing duplicate share parameters. */
export function snapshotCode(
  search: string,
): { kind: 'absent' } | { kind: 'invalid' } | { kind: 'code'; code: string } {
  const values = new URLSearchParams(search).getAll('share');
  if (values.length === 0) return { kind: 'absent' };
  if (values.length !== 1 || !/^[A-Za-z0-9]{6}$/.test(values[0])) return { kind: 'invalid' };
  return { kind: 'code', code: values[0] };
}

/**
 * A GitHub sign-in answer at the app's root: its `state`, with a success `code` or an OAuth
 * `error`. One predicate for startup and routing, so a stray `state` or `error_description`
 * beside a share code is not mistaken for one.
 */
export function isOAuthCallback(search: string): boolean {
  const params = new URLSearchParams(search);
  return params.has('state') && (params.has('code') || params.has('error'));
}

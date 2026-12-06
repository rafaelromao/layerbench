/** Read the raw homepage query without losing duplicate share parameters. */
export function snapshotCode(
  search: string,
): { kind: 'absent' } | { kind: 'invalid' } | { kind: 'code'; code: string } {
  const values = new URLSearchParams(search).getAll('share');
  if (values.length === 0) return { kind: 'absent' };
  if (values.length !== 1 || !/^[A-Za-z0-9]{6}$/.test(values[0])) return { kind: 'invalid' };
  return { kind: 'code', code: values[0] };
}

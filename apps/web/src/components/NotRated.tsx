/** Why the numbers under it have no ratings: the letters of the text the layout cannot type. */
export function NotRated({ missing }: { missing: readonly string[] }) {
  if (missing.length === 0) return null;
  return (
    <p role="note" aria-label="Not rated" className="lb-warn-note text-xs">
      <strong>Not rated.</strong> This layout cannot type{' '}
      <span className="font-mono">{missing.join(' ')}</span>, and words left out make the numbers
      look better than they are.
    </p>
  );
}

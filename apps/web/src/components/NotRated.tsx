import type { LanguageCoverage } from '@layerbench/core';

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

/** The letters a layout lacks of each language told: words with them are skipped, or it claims it. */
export function LanguageGaps({ languages }: { languages: readonly LanguageCoverage[] }) {
  if (languages.length === 0) return null;
  return (
    <div role="note" aria-label="Language coverage" className="lb-warn-note text-xs">
      {languages.map(({ tag, name, missingRequired }) => (
        <p key={tag}>
          This layout cannot type {missingRequired.length} character
          {missingRequired.length === 1 ? '' : 's'} {name} needs:{' '}
          <span className="font-mono">{missingRequired.join(' ')}</span>.
        </p>
      ))}
    </div>
  );
}

import { Link } from '@tanstack/react-router';
import { toast } from '../state/toasts.js';
import { addressTooLong } from '../url/address-budget.js';
import type { RawSearch } from '../url/params.js';

export function AnalyzeDestination({
  search,
  label,
  children,
  className,
}: {
  search: RawSearch;
  label?: string;
  children: string;
  className: string;
}) {
  if (addressTooLong('analyze', search, window.location.origin))
    return (
      <button
        type="button"
        className={className}
        aria-label={label}
        onClick={() => toast.error('This URL would be too long. Choose a smaller layout.')}
      >
        {children}
      </button>
    );
  return (
    <Link to="/analyze" search={search as never} aria-label={label} className={className}>
      {children}
    </Link>
  );
}

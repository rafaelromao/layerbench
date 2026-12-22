/**
 * What the sign-in server answers the page, and the largest layout it takes: the page reads these,
 * and the Worker (`worker/server/`) writes them. Like the rest of the contract, this file imports
 * nothing.
 */

/** What `session` and `token` answer. */
export interface SessionAnswer {
  available: boolean;
  signedIn: boolean;
  /** Public: the page names the app with it when it sends the browser to GitHub. */
  clientId?: string;
  login?: string;
  accountId?: number;
  token?: string;
  /** Epoch milliseconds; null for a token that does not expire. */
  expiresAt?: number | null;
  /** A new sealed session, for the page to keep in place of the one it sent. */
  session?: string;
  /** Whether the user may change the Library: GitHub lets them push to its repository. */
  maintainer?: boolean;
}

/** A layout as LayerBench saves it; the largest bundled one is about 10 KB. */
export const MAX_LAYOUT_BYTES = 64 * 1024;

/** What `submit` answers. */
export interface SubmitAnswer {
  /** The pull request. */
  url?: string;
  /** The submitter's open pull request for this layout was updated rather than a new one opened. */
  reused?: boolean;
  /** An open pull request asks for this already, and was left as it is. */
  unchanged?: boolean;
  error?: string;
  /** Why the layout was refused, for the page to show. */
  reason?: string;
}

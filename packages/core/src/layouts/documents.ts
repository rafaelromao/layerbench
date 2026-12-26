import enthium from './documents/enthium.json' with { type: 'json' };

/**
 * Bundled layouts added as documents: each file in `documents/` is a layout exactly as LayerBench
 * saves it, its LayerBench JSON, named by its id. This is how a custom layout joins the Library, by a
 * pull request (README → Bundled layouts): the file, one import and one entry below, and a line on
 * the landing page. Held here as the files hold them, with no schema, so what needs only their ids
 * (`bundled-ids.ts`) loads no more; `document-layouts.ts` checks them.
 */
const DOCUMENTS: Record<string, unknown> = {
  enthium,
};

export { DOCUMENTS };

/** The ids of the layouts added as documents, without checking or building them. */
export const DOCUMENT_IDS: readonly string[] = Object.keys(DOCUMENTS);

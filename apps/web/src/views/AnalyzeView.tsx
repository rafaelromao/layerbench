import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';
import { StillWorking } from '../components/StillWorking.js';
import { useAnalysisClient } from '../engine/client-context.js';
import { useLayoutSession } from '../layout-session/use-layout-session.js';
import { useKeepDraft } from '../state/draft.js';
import { useCarried, useRememberSelection } from '../state/selection.js';
import { toast } from '../state/toasts.js';
import { useCollection } from '../storage/use-storage.js';
import { updateSearch } from '../url/navigate.js';
import {
  DEFAULT_PARAMS,
  type Params,
  parseParams,
  type RawSearch,
  settingsOf,
  toSearch,
} from '../url/params.js';
import type { Base } from '../variants/base.js';
import { variantId } from '../variants/ref.js';
import { useDeleteVariant } from './analyze/use-delete-variant.js';
import { Workbench } from './analyze/Workbench.js';
import { useAnalysisSettings } from './useAnalysisSettings.js';
import { useCorporaState } from './useCorpora.js';

/**
 * Analyze, where a layout is also edited. The link names the layout; the layout session opens it and
 * keeps the link holding it as it is edited. A reference the session wrote itself does not open the
 * layout again — that would lose the editor's history — but any other one does: following a link,
 * going back, picking another layout.
 */
export function AnalyzeView() {
  const search = useSearch({ strict: false }) as RawSearch;
  const { corpora } = useCorporaState();
  return <AnalyzeWorkbench search={search} corpora={corpora} />;
}

function AnalyzeWorkbench({
  search,
  corpora,
}: {
  search: RawSearch;
  corpora: ReturnType<typeof useCorporaState>['corpora'];
}) {
  const navigate = useNavigate();
  const client = useAnalysisClient();
  const params = useMemo(() => parseParams(search), [search]);
  useRememberSelection(params);
  const settings = useAnalysisSettings(settingsOf(params));
  const session = useLayoutSession();
  const { opening, retryDraft } = session;
  const keepDraft = useKeepDraft(opening);
  const carried = useCarried();

  // Settings are written onto whatever the link holds by then, so they never undo a layout the
  // session has just written into it.
  const setParams = useCallback(
    async (overrides: Partial<Params>) => {
      const accepted = await updateSearch(
        navigate,
        'analyze',
        (previous) => toSearch(parseParams(previous), overrides),
        {
          replace: true,
          // The same view, written again: the page stays where it was scrolled to.
          resetScroll: false,
          refused: () =>
            toast.error(
              [
                'This change would make the analysis URL too long. Shorten the layout description;',
                'the current URL is unchanged.',
              ].join(' '),
            ),
        },
      );
      if (accepted && Object.keys(overrides).some((key) => key !== 'layer'))
        await retryDraft(opening);
      return accepted;
    },
    [navigate, opening, retryDraft],
  );

  return session.status === 'open' ? (
    <Workbench
      key={session.opening}
      session={session}
      params={params}
      setParams={setParams}
      keepDraft={keepDraft}
      settings={settings}
      corpora={corpora}
      client={client}
      navigate={navigate}
    />
  ) : (
    <div className="space-y-4">
      <h1 className="sr-only">Analyze</h1>
      {session.status === 'failed' ? (
        // A layout that will not open leaves the way to every other one: the page is never only
        // the error.
        <div role="alert" className="alert alert-error text-sm flex flex-col items-start gap-2">
          <p className="font-semibold">This layout cannot be opened.</p>
          <p className="whitespace-pre-line [overflow-wrap:anywhere]">{session.error}</p>
          <div className="flex flex-wrap gap-2">
            <Link to="/library" search={carried()} className="btn btn-sm">
              Open another layout
            </Link>
            <DeleteUnopened
              storedId={session.storedId}
              onDeleted={(base) => {
                if (base) void session.open(base.ref);
                else navigate({ to: '/library', search: carried() });
              }}
            />
          </div>
        </div>
      ) : (
        <>
          <span className="loading loading-dots loading-md" />
          <StillWorking after={10_000}>
            This layout is taking longer than it should to open. If LayerBench is open in another
            tab, close that tab, then reload.
          </StillWorking>
        </>
      )}
    </div>
  );
}

/**
 * Delete variant for one that will not open, which has no editor to be deleted from: nothing where
 * what will not open is no variant kept here. A custom layout is deleted from its card in the Library.
 */
function DeleteUnopened({
  storedId,
  onDeleted,
}: {
  storedId: string | null;
  onDeleted: (base: Base | null) => void;
}) {
  const id = storedId === null ? null : variantId(storedId);
  const variant = useCollection('variants').entries.find((v) => v.id === id);
  const askToDelete = useDeleteVariant();
  if (!variant) return null;
  const remove = async () => {
    const { id, name, base: known = null } = variant;
    const deleted = await askToDelete(id, { name, known, version: null });
    if (deleted) onDeleted(deleted.base);
  };
  return (
    <button type="button" className="btn btn-sm" onClick={() => void remove()}>
      Delete variant
    </button>
  );
}

export { DEFAULT_PARAMS };

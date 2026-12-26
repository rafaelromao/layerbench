import { type CorpusManifest, messageOf, slug } from '@layerbench/core';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HelpLink } from '../components/HelpLink.js';
import { customRef } from '../custom/ref.js';
import { useAnalysisClient } from '../engine/client-context.js';
import type { CorpusFactsDTO } from '../engine/protocol.js';
import { HELP } from '../guide/help.js';
import { useToAnalyze } from '../state/draft.js';
import { useRememberCorpus } from '../state/selection.js';
import { toast } from '../state/toasts.js';
import { useStorage } from '../storage/use-storage.js';
import type { RawSearch } from '../url/params.js';
import { AnalyzeDestination } from './AnalyzeDestination.js';
import { CUSTOM_TEXTS, firstCorpus, isTransient, orderCorpora } from './corpus-groups.js';

const MIN_CUSTOM_CHARS = 1_000;
const MAX_SAVED_SAMPLE_BYTES = 900_000;
const MAX_UPLOAD_BYTES = 5_000_000;

function FactsColumn({
  title,
  entries,
  total,
}: {
  title: string;
  entries: [string, number][];
  total: number;
}) {
  return (
    <div>
      <h3 className="text-xs uppercase tracking-wide opacity-60 mb-1">{title}</h3>
      <ol className="space-y-0.5">
        {entries.map(([symbol, count]) => (
          <li key={symbol} className="flex justify-between font-mono text-xs">
            <span>{symbol === ' ' ? '␣' : symbol}</span>
            <span className="opacity-70 tabular-nums">
              {total > 0 ? ((count / total) * 100).toFixed(2) : '0.00'}%
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Facts({ facts }: { facts: CorpusFactsDTO }) {
  return (
    <div className="grid gap-4 md:grid-cols-4">
      <FactsColumn title="Letters" entries={facts.letters} total={facts.symbols} />
      <FactsColumn title="Bigrams" entries={facts.bigrams} total={facts.symbols} />
      <FactsColumn title="Trigrams" entries={facts.trigrams} total={facts.symbols} />
      <FactsColumn title="Words" entries={facts.topWords} total={facts.words} />
    </div>
  );
}

function CorpusList({
  corpora,
  selectedId,
}: {
  corpora: CorpusManifest[];
  selectedId: string | null;
}) {
  const navigate = useNavigate();
  return (
    <ul className="menu bg-base-100 border border-base-300 rounded-box p-2">
      {corpora.map((c) => (
        <li key={c.id}>
          <button
            type="button"
            className={c.id === selectedId ? 'menu-active' : ''}
            onClick={() => navigate({ to: '/corpus', search: { id: c.id } })}
          >
            <span className="flex flex-col items-start">
              <span className="text-sm">{c.name}</span>
              <span className="text-[11px] opacity-70">
                {c.language} · {c.words.toLocaleString('en-US')} words
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function CorpusView() {
  const search = useSearch({ strict: false }) as RawSearch;
  const navigate = useNavigate();
  useRememberCorpus(search.id);
  // Analyzing with a corpus keeps the rules and the rest of the choices in force, and that corpus
  // alone: a second one mixed in before is left out.
  const toAnalyze = useToAnalyze();
  const client = useAnalysisClient();
  const storage = useStorage();

  const [corpora, setCorpora] = useState<CorpusManifest[]>([]);
  /** The selected corpus as the engine has it, once read: a custom text's list entry lacks a size. */
  const [details, setDetails] = useState<CorpusManifest | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const [facts, setFacts] = useState<CorpusFactsDTO | null>(null);
  const [customText, setCustomText] = useState('');
  const [customName, setCustomName] = useState('My corpus');
  const [customLanguage, setCustomLanguage] = useState('custom');
  const [custom, setCustom] = useState<CorpusManifest | null>(null);
  const [customFacts, setCustomFacts] = useState<CorpusFactsDTO | null>(null);
  /** Counts the texts saved here, as one saved over is read again though the link names the same. */
  const [saves, setSaves] = useState(0);
  /** Whether this page is still open, as a save can outlast it. */
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  useEffect(() => {
    client
      .listCorpora()
      .then(setCorpora)
      .catch(() => setCorpora([]));
  }, [client]);

  // The page opens on English, the first text in every picker.
  const selectedId = search.id ?? firstCorpus(corpora)?.id ?? null;
  const selected = useMemo(
    () => (details?.id === selectedId ? details : corpora.find((c) => c.id === selectedId)) ?? null,
    [corpora, details, selectedId],
  );
  // A text built here has its own card until it is saved, and a blend made in Analyze is not a text
  // of its own: the list is what comes with the app, and what was saved.
  const ordered = orderCorpora(corpora);
  const bundled = ordered.texts.filter((c) => !isTransient(c));
  const customTexts = ordered.custom;

  // biome-ignore lint/correctness/useExhaustiveDependencies: a save reads the text again
  useEffect(() => {
    let cancelled = false;
    if (!selectedId) return;
    setFacts(null);
    setMissing(null);
    client
      .loadCorpus(selectedId)
      .then((m) => {
        if (!cancelled) setDetails(m);
      })
      .catch((e) => {
        if (!cancelled) setMissing(messageOf(e));
      });
    client
      .corpusFacts(selectedId)
      .then((f) => {
        if (!cancelled) setFacts(f);
      })
      .catch(() => {
        if (!cancelled) setFacts(null);
      });
    return () => {
      cancelled = true;
    };
  }, [client, selectedId, saves]);

  const build = useCallback(
    async (text: string) => {
      if (text.length < MIN_CUSTOM_CHARS) {
        toast.error(
          `Custom corpus needs at least ${MIN_CUSTOM_CHARS.toLocaleString('en-US')} characters`,
        );
        return;
      }
      const manifest = await client.buildCustomCorpus(text, customName, customLanguage);
      setCustom(manifest);
      setCustomFacts(await client.corpusFacts(manifest.id));
      setCustomText('');
    },
    [client, customName, customLanguage],
  );

  const onUpload = useCallback(
    async (file: File) => {
      if (file.size > MAX_UPLOAD_BYTES) {
        toast.error('That file is larger than 5 MB');
        return;
      }
      await build(await file.text());
    },
    [build],
  );

  const save = useCallback(async () => {
    if (!custom) return;
    const doc = await client.corpusDocument(custom.id);
    const bytes = new TextEncoder().encode(String(doc.sample ?? '')).length;
    if (bytes > MAX_SAVED_SAMPLE_BYTES) {
      toast.error(
        `Sample too large to save (limit ${MAX_SAVED_SAMPLE_BYTES / 1000} kB); it still works in this session`,
      );
      return;
    }
    const id = slug(custom.name);
    try {
      await storage.put('corpora', id, doc, { message: `Save corpus ${custom.name}` });
      // Saved again under a name already in use, it replaces the text the engine had by that name.
      await client.registerCorpus(customRef(id), doc);
      toast.info(`Saved corpus ${id}`);
      setCorpora(await client.listCorpora());
      setSaves((n) => n + 1);
      if (open.current) {
        navigate({ to: '/corpus', search: { id: customRef(id) }, resetScroll: false });
      }
    } catch (e) {
      toast.error(`Save failed: ${messageOf(e)}`);
    }
  }, [custom, client, storage, navigate]);

  return (
    <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <aside className="space-y-3">
        <div className="flex items-center gap-2">
          <h1 className="text-sm uppercase tracking-wide opacity-60">Corpora</h1>
          <HelpLink help={HELP.corpus} />
        </div>
        <CorpusList corpora={bundled} selectedId={selectedId} />
        {customTexts.length > 0 && (
          <>
            <h2 className="text-xs uppercase tracking-wide opacity-60">{CUSTOM_TEXTS}</h2>
            <CorpusList corpora={customTexts} selectedId={selectedId} />
          </>
        )}
        {selectedId && (
          <AnalyzeDestination
            search={toAnalyze({ corpus: selectedId, corpus2: undefined, mix: undefined })}
            className="btn btn-primary btn-sm w-full"
          >
            Analyze with this corpus
          </AnalyzeDestination>
        )}
      </aside>

      <div className="space-y-4">
        {missing && !selected && (
          <div role="alert" className="alert alert-warning text-sm">
            {missing}
          </div>
        )}
        {selected && (
          <section className="card bg-base-100 border border-base-300">
            <div className="card-body gap-3 p-4">
              <h2 className="font-semibold text-sm">{selected.name}</h2>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
                <dt className="opacity-60">Language</dt>
                <dd>{selected.language}</dd>
                {selected.license && (
                  <>
                    <dt className="opacity-60">License</dt>
                    <dd>{selected.license}</dd>
                  </>
                )}
                {selected.source && (
                  <>
                    <dt className="opacity-60">Source</dt>
                    <dd className="break-all">{selected.source}</dd>
                  </>
                )}
                {selected.description && (
                  <>
                    <dt className="opacity-60">Description</dt>
                    <dd>{selected.description}</dd>
                  </>
                )}
                <dt className="opacity-60">Size</dt>
                <dd>
                  {selected.words.toLocaleString('en-US')} words
                  {selected === details && ` · ${selected.symbols.toLocaleString('en-US')} symbols`}
                </dd>
              </dl>
              {facts ? (
                <Facts facts={facts} />
              ) : (
                <div className="flex items-center gap-2 py-4">
                  <span className="loading loading-dots loading-xs" />
                  <span className="text-sm opacity-70">counting…</span>
                </div>
              )}
            </div>
          </section>
        )}

        <section className="card bg-base-100 border border-base-300">
          <div className="card-body gap-3 p-4">
            <div>
              <h2 className="font-semibold text-sm">Custom corpus</h2>
              <p className="text-xs opacity-70">
                Paste or upload your own text. It is normalized the same way the bundled corpora
                are, and stays in this browser until you save it, when it joins your custom texts.
              </p>
            </div>

            <form
              id="custom-corpus-form"
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                void build(customText);
              }}
            >
              <div className="flex flex-wrap gap-2">
                <label className="form-control">
                  <span className="label-text text-xs">Name</span>
                  <input
                    aria-label="Corpus name"
                    className="input input-sm input-bordered"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                  />
                </label>
                <label className="form-control">
                  <span className="label-text text-xs">Language</span>
                  <select
                    aria-label="Language"
                    className="select select-sm select-bordered"
                    value={customLanguage}
                    onChange={(e) => setCustomLanguage(e.target.value)}
                  >
                    <option value="en">en</option>
                    <option value="pt">pt</option>
                    <option value="es">es</option>
                    <option value="fr">fr</option>
                    <option value="it">it</option>
                    <option value="de">de</option>
                    <option value="custom">custom</option>
                  </select>
                </label>
                <label className="form-control">
                  <span className="label-text text-xs">Upload</span>
                  <input
                    type="file"
                    accept=".txt,.md"
                    aria-label="Upload a text file"
                    className="file-input file-input-sm file-input-bordered"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void onUpload(file);
                    }}
                  />
                </label>
              </div>

              <textarea
                aria-label="Corpus text"
                rows={6}
                className="textarea textarea-bordered w-full font-mono text-xs"
                placeholder="Paste text here…"
                value={customText}
                onChange={(e) => setCustomText(e.target.value)}
              />

              <div className="flex flex-wrap gap-2">
                <button type="submit" className="btn btn-sm btn-primary">
                  Build corpus
                </button>
                {custom && (
                  <>
                    <button type="button" className="btn btn-sm" onClick={save}>
                      Save to library
                    </button>
                    <AnalyzeDestination
                      search={toAnalyze({ corpus: custom.id, corpus2: undefined, mix: undefined })}
                      className="btn btn-sm btn-ghost"
                    >
                      Analyze with it
                    </AnalyzeDestination>
                  </>
                )}
              </div>
            </form>

            {custom && (
              <>
                <p className="text-xs opacity-70 font-mono">
                  {custom.name} · {custom.words.toLocaleString('en-US')} words · id {custom.id}
                </p>
                {customFacts && <Facts facts={customFacts} />}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

export { MAX_SAVED_SAMPLE_BYTES };

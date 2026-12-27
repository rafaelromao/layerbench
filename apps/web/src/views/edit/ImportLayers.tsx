import { applyEdit, type Layout, messageOf } from '@layerbench/core';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { type Opened, openLayout } from '../../layout-session/open.js';
import { useCollection, useStorage } from '../../storage/use-storage.js';
import { LayoutOptions } from '../LayoutOptions.js';
import type { PanelProps } from './panel-props.js';

/** Read a second layout without asking the session to switch away from the draft. */
export function ImportLayers({ state, send, onClose }: PanelProps & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const warning = useId();
  const custom = useCollection('layouts');
  const variants = useCollection('variants');
  const storage = useStorage();
  const [ref, setRef] = useState('');
  const [opened, setOpened] = useState<Opened | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (!ref) return;
    let live = true;
    setSelected([]);
    setOpened(null);
    void openLayout(ref, storage).then(
      (result) => {
        if (live) setOpened(result);
      },
      (error) => {
        if (live) setOpened({ ok: false, error: messageOf(error) });
      },
    );
    return () => {
      live = false;
    };
  }, [ref, storage]);

  const source = opened?.ok ? opened.layout : null;
  const preview = useMemo(
    () =>
      source && selected.length
        ? applyEdit(state.layout, { kind: 'importLayers', source, layers: selected })
        : null,
    [state.layout, source, selected],
  );
  const ready = preview?.status === 'landed' ? preview : null;
  // Consent belongs only to the exact proposal shown, including its original draft.
  const [accepted, setAccepted] = useState<typeof ready>(null);
  const losses = ready?.at.imported?.losses ?? [];
  const canImport = ready !== null && (losses.length === 0 || accepted === ready);
  const copies = ready?.layout.layers.slice(state.layout.layers.length) ?? [];
  const unreachable = ready?.at.imported?.unreachable ?? [];
  const close = () => dialog.current?.close();
  return (
    <dialog
      className="modal"
      ref={dialog}
      aria-labelledby={title}
      onClose={onClose}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="modal-box flex max-h-[90dvh] max-w-md flex-col gap-4 p-4 sm:p-6">
        <h2 id={title} className="font-semibold text-base">
          Import layers
        </h2>
        <div className="min-h-0 space-y-3 overflow-y-auto text-sm wrap-anywhere">
          <label className="block space-y-1">
            <span className="font-medium">Source layout</span>
            <select
              className="select select-sm w-full"
              value={ref}
              onChange={(e) => {
                setRef(e.target.value);
                setSelected([]);
                setOpened(null);
              }}
            >
              <LayoutOptions
                custom={custom.entries}
                variants={variants.entries}
                current=""
                currentName="Choose a layout…"
              />
            </select>
          </label>
          {ref && !opened && <p role="status">Reading layout…</p>}
          {opened && !opened.ok && (
            <p role="alert" className="text-error">
              {opened.error}
            </p>
          )}
          {source && <LayerChoices source={source} selected={selected} onChange={setSelected} />}
          {preview?.status === 'refused' && (
            <p role="alert" className="text-error">
              {preview.message}
            </p>
          )}
          <div role="status" className="space-y-2">
            {ready && (
              <p>
                <strong>New layers</strong> · {copies.map((l) => l.name).join(', ')}
              </p>
            )}
            {unreachable.length > 0 && (
              <p className="text-xs">
                {unreachable.join(', ')} cannot be reached from the base. To assign a layer key,
                open Board, pick a key on the base, choose Layer and select its target.
              </p>
            )}
            {losses.length > 0 && (
              <p className="font-medium">Review these changes before importing</p>
            )}
          </div>
          {losses.length > 0 && (
            <div className="rounded-box bg-base-200 p-3">
              <ul id={warning} className="list-disc space-y-1 ps-4 text-xs">
                {losses.map((loss, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: A fixed preview can list identical changes on different rules.
                  <li key={i}>{loss}</li>
                ))}
              </ul>
              <label className="mt-2 flex min-h-10 items-center gap-2 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  className="checkbox checkbox-sm"
                  aria-describedby={warning}
                  checked={accepted === ready}
                  onChange={(e) => setAccepted(e.target.checked ? ready : null)}
                />
                I accept these changes
              </label>
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-ghost btn-sm" onClick={close}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!canImport}
            onClick={() => {
              if (canImport) {
                close();
                send({ type: 'importLayers', preview: ready });
              }
            }}
          >
            Import
          </button>
        </div>
      </div>
    </dialog>
  );
}

function LayerChoices({
  source,
  selected,
  onChange,
}: {
  source: Layout;
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  return (
    <fieldset>
      <legend className="font-medium">Layers to copy</legend>
      {source.layers.map((layer, i) => {
        const checked = selected.includes(layer.id);
        return (
          <label className="flex min-h-10 items-center gap-3 cursor-pointer" key={layer.id}>
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={checked}
              onChange={() =>
                onChange(
                  checked ? selected.filter((id) => id !== layer.id) : [...selected, layer.id],
                )
              }
            />
            <span>{layer.name ?? layer.id}</span>
            {i === 0 && <span className="badge badge-ghost badge-sm">base</span>}
          </label>
        );
      })}
    </fieldset>
  );
}

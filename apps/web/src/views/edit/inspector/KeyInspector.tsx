import {
  type Binding,
  blockedThumbs,
  describeReach,
  keyBinding,
  layerDefault,
  legend,
  legendText,
  reachKeys,
} from '@layerbench/core';
import { type Dispatch, useMemo } from 'react';
import { HelpLink } from '../../../components/HelpLink.js';
import { HELP } from '../../../guide/help.js';
import { fillEmptyTap } from '../empty-tap.js';
import type { EditAction, EditState } from '../reducer.js';
import { BindingEditor } from './bodies.js';
import { kindInfo, kindOf } from './kinds.js';
import { SelectionInspector } from './SelectionInspector.js';
import { FromThisLayout, useEditorScope } from './shared.js';
import { BindingTextLine } from './TextLine.js';

export interface KeyInspectorProps {
  state: EditState;
  send: Dispatch<EditAction>;
  /** Hand keyboard focus back to a key on the board. */
  focusKey: (keyId: string) => void;
  /** Bring the whole board into view: what Swap with… and Copy to… wait for is a tap on it. */
  revealBoard: () => void;
}

/**
 * How a key is picked and edited, in words: what the Board tab says under the tabs, where it is
 * read before a key is touched. The editor itself, once a key is selected, opens by the board.
 */
export function KeyHint({ className = '' }: { className?: string }) {
  return (
    <section className={`min-w-0 space-y-1 ${className}`} aria-label="Key">
      {/* What the hint is about: moving keys, which leads on to several keys at once. Floated, so
          the words go on beside it rather than under a line of its own. */}
      <HelpLink help={HELP.moving} className="float-right ml-2" />
      <h2 className="text-sm font-semibold">Key</h2>
      {/* A phone has the board under it: the hint is short there, the rest behind the "?". */}
      <p className="text-xs opacity-70 sm:hidden">
        Tap a key to edit it; drag it onto another to swap.
      </p>
      <p className="text-xs opacity-70 max-sm:hidden">
        Tap or click a key on the board to edit it. Drag a key onto another to swap the two — hold
        Alt to copy instead. To send a key to another layer, select it and use Send to layer….
        Shift-click keys, or rest a finger on them, to select several and send, copy or clear them
        together.
      </p>
      <p className="text-xs opacity-70 lb-pointer-hint">
        On a focused key, typing sets it — <span className="font-mono">ç</span>,{' '}
        <span className="font-mono">&amp;lt nav a</span> — Delete makes it do nothing, and the arrow
        keys move between keys.
      </p>
    </section>
  );
}

/**
 * Everything about the selected key, in one place that is the same on a phone and at a desk: what
 * the key is, the moves that put it somewhere else, the controls for that kind of key, the keys the
 * layout already has to reuse, the binding as text for typing, and clearing it. With no key
 * selected there is nothing to edit, so nothing is drawn: how to pick one is the Board tab's
 * `KeyHint`.
 */
export function KeyInspector(props: KeyInspectorProps) {
  const { state } = props;
  // Several keys: what can be done to them together, rather than the editor of one.
  if (state.selected !== null && state.also.length > 0) {
    return <SelectionInspector state={state} send={props.send} focusKey={props.focusKey} />;
  }
  if (state.selected === null || !state.compiled.keyIndex.has(state.selected)) return null;
  // Remounts per key and layer, so a half-typed field never follows the selection to another key.
  const id = state.selected;
  return <Inspector key={`${state.layer}:${id}`} {...props} keyId={id} />;
}

function Inspector({
  state,
  send,
  focusKey,
  revealBoard,
  keyId,
}: KeyInspectorProps & { keyId: string }) {
  const { compiled, layout, layer } = state;
  const activeLayer = compiled.layers[layer];
  const pos = compiled.keyIndex.get(keyId) as number;
  const drawn = activeLayer.bindings[pos];
  const shown = legend(compiled, drawn);
  const authored = keyBinding(layout, layer, keyId);
  // A key with nothing of its own takes the layer's default, which is what editing starts from.
  const current: Binding = authored ?? layerDefault(layout, layer);
  const scope = useEditorScope(compiled);
  const text = scope.text;
  // How this key brings the layer on, said where a phone user can read it.
  const reach = useMemo(() => {
    const k = reachKeys(compiled, layer).find((x) => x.pos === pos);
    if (!k) return null;
    const text = describeReach(compiled, layer, k);
    return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
  }, [compiled, layer, pos]);
  const blockedThumb = useMemo(
    () => blockedThumbs(compiled, layer).includes(pos),
    [compiled, layer, pos],
  );
  // Like the board, leave a silent layer activator marked as held, not unreachable.
  const silent = shown.kind === 'trans' || drawn.kind === 'none';
  const blocked = blockedThumb && (!reach || !silent);

  const commit = (binding: Binding) => {
    // A change that changes nothing gives the key's binding back, and is no edit: it would mark
    // the layout unsaved and leave a step to undo for nothing.
    if (binding === current) return;
    send({
      type: 'edit',
      edit: { kind: 'bind', layer: activeLayer.id, keys: [keyId], binding },
      say: `${keyId} set to ${legendText(legend(compiled, binding)) || 'nothing'}`,
    });
  };
  // A cleared key does nothing: it does not fall back to the layer's default, which above the base
  // would let the key below show through.
  const clear = () =>
    send({
      type: 'edit',
      edit: { kind: 'bind', layer: activeLayer.id, keys: [keyId], binding: { kind: 'none' } },
      say: `${keyId} cleared`,
    });
  const otherLayers = compiled.layers.filter((l) => l.idx !== layer);
  // The selection follows the board to other layers; the move armed is this key's on its own only.
  const armed = state.swapFrom === keyId && state.swapLayer === activeLayer.id;

  return (
    <fieldset
      className="lb-inspector card bg-base-100 border border-base-300 min-w-0"
      aria-label={`Edit ${keyId}`}
    >
      <div className="card-body p-3 gap-3 min-w-0">
        <header className="flex items-start gap-3">
          <div className="lb-inspector-cap" aria-hidden="true">
            <span className="lb-inspector-cap-tap">{shown.tap || '·'}</span>
            {shown.hold && <span className="lb-inspector-cap-hold">{shown.hold}</span>}
          </div>
          <div className="flex-1 min-w-0 space-y-0.5">
            <p className="flex flex-wrap items-center gap-x-2 text-xs">
              <span className="badge badge-neutral badge-sm font-mono">{keyId}</span>
              <span className="opacity-70">{activeLayer.name}</span>
              <span className="opacity-70">
                {kindInfo(kindOf(authored)).label}
                {authored === undefined ? ' · layer default' : ''}
              </span>
            </p>
            <p className="text-xs opacity-80">{shown.detail}</p>
            {reach && <p className="text-xs opacity-80">{reach}</p>}
          </div>
          <HelpLink help={HELP.editKey} className="mt-2" />
          <button
            type="button"
            className="btn btn-ghost btn-sm btn-square"
            aria-label="Close the key editor"
            onClick={() => {
              send({ type: 'deselect' });
              focusKey(keyId);
            }}
          >
            ✕
          </button>
        </header>

        {blocked && (
          <p role="note" className="text-xs text-warning">
            Unreachable on {activeLayer.name}: this thumb is busy keeping the layer active. Move the
            binding to a free key or change how the layer is reached.
          </p>
        )}

        {/* The moves come first: they are what a key is edited with most. */}
        <div className="lb-key-actions">
          <button
            type="button"
            className={`btn btn-xs ${armed && state.swapMode === 'swap' ? 'btn-primary' : ''}`}
            onClick={() => {
              send({ type: 'startSwap', mode: 'swap' });
              revealBoard();
            }}
          >
            Swap with…
          </button>
          <button
            type="button"
            className={`btn btn-xs ${armed && state.swapMode === 'copy' ? 'btn-primary' : ''}`}
            onClick={() => {
              send({ type: 'startSwap', mode: 'copy' });
              revealBoard();
            }}
          >
            Copy to…
          </button>
          {otherLayers.length > 0 && (
            <select
              aria-label={`Send ${keyId} to another layer`}
              className="select select-xs select-bordered w-auto"
              value=""
              onChange={(e) => {
                const layerId = e.target.value;
                if (!layerId) return;
                send({
                  type: 'edit',
                  edit: {
                    kind: 'send',
                    layer: activeLayer.id,
                    toLayer: layerId,
                    keys: [keyId],
                    mode: 'move',
                  },
                  say: `${keyId} sent to ${layerId}`,
                });
              }}
            >
              <option value="">Send to layer…</option>
              {otherLayers.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <BindingEditor scope={scope} value={current} onChange={commit} />

        <FromThisLayout compiled={compiled} layout={layout} onPick={commit} />

        <BindingTextLine
          compiled={compiled}
          keyId={keyId}
          binding={authored}
          ctx={text}
          focusRequest={state.focusRequest}
          onCommit={(binding, text) =>
            commit(
              [...text].length === 1 && binding.kind === 'kp'
                ? fillEmptyTap(current, binding)
                : binding,
            )
          }
          onClear={clear}
          onDone={() => focusKey(keyId)}
        />

        <div className="lb-key-actions border-t border-base-300 pt-2">
          <button
            type="button"
            className="btn btn-xs btn-ghost text-error"
            disabled={authored === undefined}
            onClick={clear}
          >
            Clear
          </button>
        </div>
      </div>
    </fieldset>
  );
}

import { exportKeymapDrawer, reachKeys, slug, toCanonicalJson } from '@layerbench/core';
import { useMemo, useState } from 'react';
import { track } from '../../analytics/client.js';
import { toast } from '../../state/toasts.js';
import { Carousel, CarouselHint, Slide } from './Carousel.js';
import { Segment } from './inspector/controls.js';
import type { PanelProps } from './panel-props.js';
import type { EditState } from './reducer.js';

/**
 * The layout as a keymap-drawer file, to draw it with keymap-drawer or to bring it back later. It
 * is a drawing: what a legend cannot say, such as an adaptive key's branches, is drawn and not
 * written.
 */
function keymapDrawerYaml(layout: EditState['layout'], compiled: EditState['compiled']): string {
  // The keys that reach each layer, which the file marks `held` there as keymap-drawer does. A
  // key on the layer itself that turns it on again is pressed there, not held to get there.
  const reach = compiled.layers.map(
    (l) =>
      new Set(
        reachKeys(compiled, l.idx)
          .filter((k) => k.routes.some((r) => r.via !== l.idx))
          .map((k) => compiled.keys[k.pos].id),
      ),
  );
  return exportKeymapDrawer(
    layout,
    { keys: compiled.keys, family: compiled.geometry.family },
    (li, id) => compiled.layers[li]?.bindings[compiled.keyIndex.get(id) ?? -1],
    (li, id) => reach[li]?.has(id) ?? false,
  );
}

/**
 * Export: the document itself, for reading and for pasting one in — or as keymap-drawer draws it.
 * The controls are one card, the format choice over two buttons that keep their places in either
 * format, and the text a wide card beside it that scrolls inside itself.
 */
export function ExportPanel({ state, send }: PanelProps) {
  const [format, setFormat] = useState<'json' | 'yaml'>('json');
  const { compiled, layout } = state;
  const text = state.jsonText || JSON.stringify(toCanonicalJson(layout), null, 2);
  const yaml = useMemo(
    () => (format === 'yaml' ? keymapDrawerYaml(layout, compiled) : ''),
    [format, layout, compiled],
  );
  const download = () => {
    const url = URL.createObjectURL(new Blob([yaml], { type: 'application/yaml' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug(layout.name) || 'layout'}.keymap.yaml`;
    a.click();
    track('layout_exported', { format: 'yaml' });
    URL.revokeObjectURL(url);
  };
  const copy = () =>
    navigator.clipboard
      ?.writeText(yaml)
      .then(() => {
        track('layout_exported', { format: 'yaml' });
        toast.info('Copied the keymap-drawer YAML');
      })
      .catch(() => {
        track('operation_failed', { operation: 'export', category: 'unavailable' });
        toast.error('The browser would not copy; select the text instead');
      });
  return (
    // No form: Enter on a format choice would otherwise load the text into the editor.
    <div className="space-y-2 min-w-0">
      <Carousel label="Export">
        <Slide className="lb-export-controls">
          <Segment
            label="Format"
            size="sm"
            fill
            options={[
              ['json', 'LayerBench JSON'],
              ['yaml', 'keymap-drawer YAML'],
            ]}
            value={format}
            onChange={setFormat}
          />
          {/* The same two places in both formats, the primary action on the right. */}
          <fieldset
            aria-label={format === 'yaml' ? 'Export the file' : 'The text'}
            className="lb-export-actions"
          >
            {format === 'yaml' ? (
              <>
                <button type="button" className="btn btn-sm btn-outline" onClick={download}>
                  Download .yaml
                </button>
                <button type="button" className="btn btn-sm btn-primary" onClick={copy}>
                  Copy
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  onClick={() => send({ type: 'jsonChange', text: '' })}
                >
                  Refresh from editor
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() =>
                    send({ type: 'edit', edit: { kind: 'replaceLayout', json: text } })
                  }
                >
                  Load into editor
                </button>
              </>
            )}
          </fieldset>
          {/* Two lines at most, the rest in the title: the slide never scrolls for an error. */}
          {format === 'json' && state.jsonError && (
            <p
              className="lb-export-message line-clamp-2 text-error text-xs"
              title={state.jsonError}
            >
              {state.jsonError}
            </p>
          )}
          {/* On a phone this card fills the strip and the text is out of sight past its right edge:
              say so. Beside the text, at a desk, there is nothing to say. */}
          <p className="lb-export-cue sm:hidden" aria-hidden="true">
            The text is in the next card →
          </p>
        </Slide>
        <Slide className="lb-export-slide">
          {format === 'yaml' ? (
            <textarea
              wrap="off"
              aria-label="keymap-drawer YAML"
              readOnly
              className="textarea textarea-bordered lb-export-text font-mono text-xs"
              value={yaml}
            />
          ) : (
            <textarea
              wrap="off"
              aria-label="Layout JSON"
              onCopy={(event) => {
                const { selectionStart, selectionEnd } = event.currentTarget;
                if (!state.jsonText && selectionStart === 0 && selectionEnd === text.length)
                  track('layout_exported', { format: 'json' });
              }}
              className="textarea textarea-bordered lb-export-text font-mono text-xs"
              value={text}
              onChange={(e) => send({ type: 'jsonChange', text: e.target.value })}
            />
          )}
        </Slide>
      </Carousel>
      <CarouselHint>
        {format === 'yaml' ? (
          <>
            The text is in the next card, to the right of the buttons. Draw it with{' '}
            <span className="font-mono">keymap draw</span>. Keys whose legends cannot say everything
            they do come back from this file simpler: an adaptive key as a plain key typing its
            default, a macro as the text it types, without its other steps.
          </>
        ) : (
          'The text is in the next card, to the right of the buttons: the whole layout, as LayerBench JSON to read or to paste one in, or as a keymap-drawer file.'
        )}
      </CarouselHint>
    </div>
  );
}

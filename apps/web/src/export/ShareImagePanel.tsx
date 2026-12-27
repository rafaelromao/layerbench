import type { CompiledLayout, Layout } from '@layerbench/core';
import { messageOf } from '@layerbench/core';
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { track } from '../analytics/client.js';
import { useGitHubSession } from '../auth/github-session.js';
import { Keyboard, typingCombos } from '../components/Keyboard.js';
import { MAX_STORED_TARGET_CHARS } from '../contract/share-contract.js';
import { formatShare } from '../engine/heat.js';
import { chooseLink, type FrozenLink } from '../sharing/link-choice.js';
import { sharePublication } from '../sharing/publication.js';
import { useShortLinksAvailable } from '../sharing/ShortLinkControl.js';
import { toast } from '../state/toasts.js';
import { creditOf, EDITOR_MAX, editorName, imageFileName, loginName } from './credits.js';
import { rememberEditor, rememberedEditor } from './editor-name.js';
import { plain } from './plain-text.js';
import {
  type Composed,
  canCopyImage,
  composeCard,
  copyImage,
  downloadBlob,
  inlineBoard,
  type Palette,
  readPalette,
  renderPng,
  svgDataUrl,
} from './share-card.js';
import type { SummaryCell } from './summary.js';

/** One layer of a layout, with the heat the page shows it with. */
export interface ShareLayer {
  name: string;
  /** Position to 0–1 heat on the layer, on the scale the page uses. */
  heat: Record<number, number>;
  /** The share of the typing the layer does, 0–1; null when it is not known. */
  share: number | null;
}

/** One layout on the image: its layers, the first alone or all of them, with their heat. */
export interface ShareBoard {
  /** `A` or `B` when two layouts are on the image; null for one. */
  tag: string | null;
  layout: Pick<Layout, 'name' | 'author' | 'link'>;
  /** The layout as written, whose keys are drawn. */
  compiled: CompiledLayout;
  /** The layout as the analysis types it, whose combos are drawn. */
  typed: CompiledLayout;
  /** Every layer that can be drawn, in order (at most `MAX_LAYERS`). */
  layers: ShareLayer[];
  /** How many layers the layout has: more than `layers` where it has more than a card holds. */
  layerTotal: number;
  /** The page's Summary for the layout, drawn under its board as a compact table. */
  summary: SummaryCell[];
  /** The letters it lacks for which none of them is rated, said over them; empty for a rated one. */
  lacks: readonly string[];
  /** What is shown has changes that are saved nowhere. */
  unsaved: boolean;
  /** Whether the combos that type are drawn. */
  combos: boolean;
}

/** What an image is made from, as it stood when the user asked for it. */
export interface ShareImage {
  boards: ShareBoard[];
  /** What the colours measure, as the page names it. */
  heat: string;
  /** What else is true of the colours: `one scale for both layouts`. */
  heatNote: string | null;
  /** The text, the rules and the switches the numbers are made on. */
  settings: string;
}

/**
 * The two numbers a layout is judged by, in words, for the description: `Effort 6.55 Good`, or
 * `Effort 6.55, SFB 0.84%, not rated for lack of f`.
 */
function headline({ summary, lacks }: ShareBoard): string | null {
  const first = summary
    .slice(0, 2)
    .map((c) => plain(`${c.label} ${c.value}${c.band ? ` ${c.band}` : ''}`))
    .join(', ');
  if (!first) return null;
  return lacks.length > 0 ? `${first}, not rated for lack of ${lacks.join(' ')}` : first;
}

/** How many of a layout's layers are drawn: the first alone, or all that a card holds. */
const layersDrawn = (b: ShareBoard, all: boolean): number => (all ? b.layers.length : 1);

/** A layer's name as it goes on the image and in its description. */
const layerName = (b: ShareBoard, l: number): string =>
  plain(b.layers[l]?.name ?? '') || `Layer ${l + 1}`;

/** The layers an image of a layout holds, in words: the first, or each by name, as far as is useful. */
function layersSaid(b: ShareBoard, all: boolean): string {
  if (!all || b.layers.length < 2) return `first layer, ${layerName(b, 0)}`;
  const names = b.layers.slice(0, 8).map((_, l) => layerName(b, l));
  const more = b.layerTotal - names.length;
  return `${b.layerTotal} layers: ${names.join(', ')}${more > 0 ? `, and ${more} more` : ''}`;
}

/**
 * What the preview shows, in words: each layout with its credit, the layer drawn, and what the
 * colours measure. The image's own text is not read out of an `<img>`, and the colours say what
 * keys are used most only to whoever sees them.
 */
function previewAlt(image: ShareImage, editor: string, all: boolean): string {
  const layouts = image.boards.map((b) => {
    const credit = creditOf(b.layout, { unsaved: b.unsaved, editor });
    return [
      `${b.tag ? `${b.tag}: ` : ''}${credit.name}`,
      credit.byline,
      credit.edits,
      layersSaid(b, all),
      headline(b),
    ]
      .filter(Boolean)
      .join(', ');
  });
  // Two layouts with every layer are in columns, the same layer of each in a row.
  const arrangement = all && image.boards.length > 1 ? ' The layouts are side by side.' : '';
  return `Preview of the image. ${layouts.join('. ')}.${arrangement} Keys are coloured by ${image.heat}, from none to the busiest key.`;
}

/**
 * The preview. Every layer is tall: the preview then scrolls, at the width it can be read at, rather
 * than shrinking to a sliver. One layer is shown whole and capped in height, so the buttons stay in
 * reach. The card draws its own border, rounded, so nothing here adds one or clips its corners.
 */
function PreviewPicture({
  src,
  width,
  height,
  alt,
  scrolls,
}: {
  src: string;
  width: number;
  height: number;
  alt: string;
  scrolls: boolean;
}) {
  if (!scrolls) {
    return (
      <img
        src={src}
        width={width}
        height={height}
        alt={alt}
        className="mx-auto block h-auto w-auto max-h-[55vh] max-w-full"
      />
    );
  }
  return (
    <section
      className="max-h-[55vh] overflow-y-auto"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be reachable by keyboard.
      tabIndex={0}
      aria-label="Preview of every layer"
    >
      <img src={src} width={width} height={height} alt={alt} className="block h-auto w-full" />
    </section>
  );
}

/**
 * The boards copied off the stage, by layout and layer, and whether they are every layer: the card
 * is made from this, not from the choice as it stands, so a choice just changed never meets the
 * boards of the one before it.
 */
type Prepared = { palette: Palette; boards: SVGSVGElement[][]; all: boolean };

// Draw each keyboard off screen and copy its resolved styles into the preview and PNG.
export function ShareImagePanel({
  image,
  link,
  onClose,
}: {
  image: ShareImage;
  link?: FrozenLink | null;
  onClose: () => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const probes = useRef<SVGSVGElement>(null);

  const editorId = useId();
  const editorHint = useId();
  const layersHint = useId();
  const login = useGitHubSession((s) => s.login);

  // Whoever is signed in made the edits they share, unless they say otherwise; a name typed
  // before is theirs to keep.
  const [typed, setTyped] = useState(() => rememberedEditor() ?? loginName(login));
  const editor = editorName(typed);
  const edited = image.boards.some((b) => b.unsaved);
  const capped = image.boards.find((b) => b.layerTotal > b.layers.length);
  const unsavedSide =
    image.boards.length === 2 && image.boards.filter((b) => b.unsaved).length === 1
      ? image.boards.find((b) => b.unsaved)?.tag
      : null;
  const [includeLink, setIncludeLink] = useState(false);
  const offer = link && 'offer' in link ? link.offer : null;
  const target = offer?.path;
  const available = useShortLinksAvailable();
  // A short link belongs to the captured layouts and layers, independent of preview options.
  const short = useSyncExternalStore(sharePublication.subscribe, () =>
    target ? sharePublication.linkFor(target) : null,
  );
  const choice = offer ? chooseLink(offer, short) : null;
  /** The address printed on the image: only one the user chose, and only the one of this view. */
  const printedLink = includeLink && choice?.kind === 'address' ? choice.url : null;

  // Every layer, not only the first: offered where a layout has more than one.
  const multiple = image.boards.some((b) => b.layers.length > 1);
  const [all, setAll] = useState(false);
  const drawAll = all && multiple;

  const combos = useMemo(
    () =>
      image.boards.map((b) => b.layers.map((_, l) => (b.combos ? typingCombos(b.typed, l) : []))),
    [image],
  );

  // The boards are on the page now, drawn: copy them once, whatever is typed in the field.
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    const host = stage.current;
    const probe = probes.current;
    if (!host || !probe) return;
    try {
      const boards = image.boards.map((b, i) =>
        Array.from({ length: layersDrawn(b, drawAll) }, (_, l) => {
          const svg = host.querySelector<SVGSVGElement>(
            `[data-share-board="${i}"][data-share-layer="${l}"] > svg`,
          );
          if (!svg) throw new Error('The board could not be drawn.');
          return inlineBoard(svg);
        }),
      );
      setPrepared({ palette: readPalette(probe), boards, all: drawAll });
      setFailure(null);
    } catch (e) {
      setFailure(messageOf(e));
    }
  }, [image, drawAll]);

  // A card that cannot be made is said, not thrown into the page: a name from a link is not
  // trusted to be one the card can hold (`plain` makes most so, and this is what is left).
  const made = useMemo((): { card: Composed; preview: string } | { error: string } | null => {
    if (!prepared) return null;
    try {
      const composed = composeCard({
        boards: image.boards.map((b, i) => ({
          tag: b.tag,
          credit: creditOf(b.layout, { unsaved: b.unsaved, editor }),
          layers: (prepared.boards[i] as SVGSVGElement[]).map((svg, l) => ({
            svg,
            name: layerName(b, l),
            share:
              b.layers[l]?.share == null
                ? null
                : `${formatShare(b.layers[l]?.share as number)} of presses`,
          })),
          // Layers the layout has that a card cannot hold, said after the last one drawn.
          omitted: prepared.all ? b.layerTotal - b.layers.length : 0,
          summary: b.summary,
          lacks: b.lacks,
        })),
        sideBySide: prepared.all && image.boards.length > 1,
        heat: image.heat,
        heatNote: image.heatNote,
        settings: image.settings,
        link: printedLink,
        palette: prepared.palette,
      });
      return { card: composed, preview: svgDataUrl(composed.svg) };
    } catch (e) {
      return { error: messageOf(e) };
    }
  }, [prepared, image, editor, printedLink]);
  const card = made && 'card' in made ? made.card : null;
  const preview = made && 'card' in made ? made.preview : null;
  // Made for what it is made from, not on every render: it names every layout and its credit.
  const alt = useMemo(
    () => previewAlt(image, editor, prepared?.all ?? false),
    [image, editor, prepared],
  );
  const problem = failure ?? (made && 'error' in made ? made.error : null);

  // The PNG is made a moment after the last change to the card, so typing a name does not make
  // one for every letter; the buttons wait for it, so a click has an image in hand to give.
  // The PNG is kept with the card it was made from, and is the PNG only while that is the card
  // shown: in the very render the card changes, the old one is no longer offered.
  const [rendered, setRendered] = useState<{ card: Composed; blob: Blob } | null>(null);
  const png = rendered && rendered.card === card ? rendered.blob : null;
  useEffect(() => {
    if (!card) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      renderPng(card)
        .then((blob) => {
          if (!cancelled) setRendered({ card, blob });
        })
        .catch((e) => {
          if (!cancelled) setFailure(messageOf(e));
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [card]);

  const fileName = imageFileName(
    image.boards.map((b) => b.layout.name),
    prepared?.all ? 'all-layers' : undefined,
  );
  const preparing = png === null && problem === null;

  return (
    <>
      {preparing && (
        <span className="ml-auto flex min-w-0 items-center gap-2 text-xs opacity-70" role="status">
          <span className="loading loading-dots loading-xs" />
          Preparing…
        </span>
      )}
      {multiple && (
        <div className="form-control min-w-0">
          <label className="label cursor-pointer justify-start gap-2 py-0">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={all}
              aria-describedby={capped ? layersHint : undefined}
              onChange={(e) => setAll(e.target.checked)}
            />
            <span className="label-text text-sm">All layers</span>
          </label>
          {capped && (
            <p id={layersHint} className="mt-1 text-xs opacity-70">
              A card holds the first {capped?.layers.length} of each.
            </p>
          )}
        </div>
      )}

      {edited && (
        <div className="form-control min-w-0 sm:max-w-sm">
          <label htmlFor={editorId} className="label-text text-xs">
            Unsaved edits by
          </label>
          <input
            id={editorId}
            className="input input-sm input-bordered"
            value={typed}
            maxLength={EDITOR_MAX}
            placeholder="your name or @handle"
            aria-describedby={unsavedSide ? editorHint : undefined}
            autoComplete="off"
            onChange={(e) => {
              setTyped(e.target.value);
              rememberEditor(e.target.value);
            }}
          />
          {unsavedSide && (
            <p id={editorHint} className="mt-1 text-xs opacity-70">
              Layout {unsavedSide} only
            </p>
          )}
        </div>
      )}

      {link === null && <p role="status">Checking the link…</p>}
      {link && 'reason' in link && (
        <p role="status">{link.reason} The image is exported without a link.</p>
      )}
      {choice?.kind === 'address' && (
        <>
          <label className="label cursor-pointer justify-start gap-2 py-0">
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              checked={includeLink}
              onChange={(e) => setIncludeLink(e.target.checked)}
            />
            <span className="label-text text-sm">Include link</span>
          </label>
          {includeLink && <p className="break-all text-xs opacity-70">{choice.url}</p>}
        </>
      )}
      {choice?.kind === 'publish' && (
        <p className="text-sm">
          {available && target && target.length <= MAX_STORED_TARGET_CHARS
            ? 'To include a link, create a short link on the Link tab.'
            : 'This link is too long for the image.'}
        </p>
      )}
      {problem !== null && (
        <p role="alert" className="alert alert-error text-sm">
          {problem}
        </p>
      )}

      {preview && card && (
        <PreviewPicture
          src={preview}
          width={card.width}
          height={card.height}
          alt={alt}
          scrolls={prepared?.all ?? false}
        />
      )}

      <div className="modal-action items-center">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
          Close
        </button>
        {canCopyImage() && (
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={png === null}
            onClick={() => {
              if (!png) return;
              copyImage(png).then(
                () => {
                  track('layout_exported', { format: 'png' });
                  toast.info('Copied the image — paste it into your post or chat');
                },
                () => {
                  track('operation_failed', { operation: 'export', category: 'unavailable' });
                  toast.error('The browser would not copy the image — download it instead');
                },
              );
            }}
          >
            {/* The words past the first are for the name and a wide screen: on a phone the three
                  buttons do not fit one row with them, and they stay in the row they are in. */}
            Copy <span className="sr-only sm:not-sr-only">image</span>
          </button>
        )}
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={png === null}
          onClick={() => {
            if (png) {
              downloadBlob(png, fileName);
              track('layout_exported', { format: 'png' });
            }
          }}
        >
          Download <span className="sr-only sm:not-sr-only">PNG</span>
        </button>
      </div>
      {/* Out of sight, not out of the page: the boards must be laid out for their styles to be
          read. The page's own `Keyboard` draws them, so they are what the page shows. */}
      <div ref={stage} aria-hidden="true" className="lb-share-stage">
        {image.boards.flatMap((b, i) =>
          b.layers.slice(0, layersDrawn(b, drawAll)).map((layer, l) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: the boards and layers are a fixed list
              key={`${i}-${l}`}
              data-share-board={i}
              data-share-layer={l}
            >
              <Keyboard
                id={`kb-share-${i}-${l}`}
                compiled={b.compiled}
                layer={l}
                heat={layer.heat}
                combos={combos[i]?.[l] ?? []}
                interactive={false}
                legendList={false}
              />
            </div>
          )),
        )}
        <svg ref={probes} width="0" height="0" />
      </div>
    </>
  );
}

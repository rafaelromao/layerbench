import { compileLayout, type Layout, legend } from '@layerbench/core';

/** Bumped when the drawing of a card changes, so every image is made again. */
export const TEMPLATE_VERSION = 'cards-1';

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

const FONT = "'DejaVu Sans', 'Liberation Sans', Arial, sans-serif";

export function esc(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** At most `max` characters, counted as code points, with an ellipsis. */
export function clip(text: string, max: number): string {
  const chars = [...text.trim()];
  return chars.length <= max ? chars.join('') : `${chars.slice(0, max - 1).join('')}…`;
}

const n = (v: number) => v.toFixed(1);

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The base layer of a layout as keys on a board, fitted to `box`: its first layer's tap legends,
 * and nothing that depends on analysis settings. Deterministic: the same layout gives the same
 * markup.
 */
export function illustration(layout: Layout, box: Box): string {
  const compiled = compileLayout(layout);
  const keys = compiled.positions.flatMap((p) => (p.key ? [{ ...p, key: p.key }] : []));
  if (keys.length === 0) return '';
  const half = (p: { key: { w: number; h: number } }) => ({ w: p.key.w / 2, h: p.key.h / 2 });
  const minX = Math.min(...keys.map((p) => p.x - half(p).w));
  const maxX = Math.max(...keys.map((p) => p.x + half(p).w));
  const minY = Math.min(...keys.map((p) => p.y - half(p).h));
  const maxY = Math.max(...keys.map((p) => p.y + half(p).h));
  const scale = Math.min(box.w / (maxX - minX), box.h / (maxY - minY));
  const offX = box.x + (box.w - (maxX - minX) * scale) / 2;
  const offY = box.y + (box.h - (maxY - minY) * scale) / 2;
  const base = compiled.layers[0];
  const parts: string[] = [];
  for (const p of keys) {
    const w = p.key.w * scale - 3;
    const h = p.key.h * scale - 3;
    const cx = offX + (p.x - minX) * scale;
    const cy = offY + (p.y - minY) * scale;
    const binding = base?.bindings[p.idx];
    const text = binding ? clip(legend(compiled, binding).tap, 3) : '';
    // Only what the card's fonts draw: a symbol they lack would be a box.
    const tap = /^[\u0020-\u024F]*$/.test(text) ? text : '';
    const rot = p.key.rotation ? ` transform="rotate(${n(p.key.rotation)} ${n(cx)} ${n(cy)})"` : '';
    parts.push(
      `<g${rot}><rect x="${n(cx - w / 2)}" y="${n(cy - h / 2)}" width="${n(w)}" height="${n(h)}" rx="${n(scale * 0.12)}" fill="#2a2247" stroke="#6d5bd0" stroke-width="1.5"/>` +
        (tap
          ? `<text x="${n(cx)}" y="${n(cy + scale * 0.15)}" font-size="${n(Math.min(scale * 0.42, 30))}" text-anchor="middle" fill="#f1ecff" font-family="${FONT}">${esc(tap)}</text>`
          : '') +
        '</g>',
    );
  }
  return parts.join('');
}

function frame(body: string): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}">` +
    '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#17112e"/><stop offset="1" stop-color="#0b0816"/></linearGradient></defs>' +
    `<rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="url(#bg)"/>` +
    `<rect x="24" y="24" width="${CARD_WIDTH - 48}" height="${CARD_HEIGHT - 48}" rx="24" fill="none" stroke="#3b2f73" stroke-width="2"/>` +
    `<rect x="56" y="48" width="56" height="56" rx="12" fill="#7c5cff"/>` +
    `<text x="84" y="88" font-size="28" font-weight="bold" text-anchor="middle" fill="#fff" font-family="${FONT}">LB</text>` +
    `<text x="128" y="88" font-size="34" font-weight="bold" fill="#f1ecff" font-family="${FONT}">LayerBench</text>` +
    `<text x="${CARD_WIDTH - 56}" y="${CARD_HEIGHT - 44}" font-size="22" text-anchor="end" fill="#a89ee0" font-family="${FONT}">Keyboard layout analyzer for complex keymaps</text>` +
    `${body}</svg>`
  );
}

const title = (text: string, x: number, y: number, size: number, anchor = 'start') =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="bold" text-anchor="${anchor}" fill="#fff" font-family="${FONT}">${esc(text)}</text>`;
const sub = (text: string, x: number, y: number, size: number, anchor = 'start') =>
  `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" fill="#c9bff7" font-family="${FONT}">${esc(text)}</text>`;

export const byline = (layout: Layout) => (layout.author ? `by ${clip(layout.author, 40)}` : '');

/** The generic placeholder, for pages that name no layout. */
export function defaultCard(): string {
  return frame(
    title('Keyboard layout analyzer', 600, 300, 64, 'middle') +
      title('for complex keymaps', 600, 380, 64, 'middle') +
      sub('Layers, one-shots, combos and macros, typed the way ZMK would', 600, 450, 28, 'middle'),
  );
}

/** One layout: its name, author and base layer. `art` is its `illustration` for the full box. */
export function layoutCard(layout: Layout, art: string): string {
  return frame(title(clip(layout.name, 30), 56, 190, 64) + sub(byline(layout), 56, 240, 30) + art);
}

/** Two layouts side by side, the first of the pair's sorted order on the left. */
export function compareCard(a: Layout, artA: string, b: Layout, artB: string): string {
  return frame(
    title(clip(a.name, 20), 56, 170, 44) +
      sub(byline(a), 56, 210, 24) +
      title(clip(b.name, 20), 656, 170, 44) +
      sub(byline(b), 656, 210, 24) +
      sub('vs', 600, 400, 30, 'middle') +
      artA +
      artB,
  );
}

export const LAYOUT_ART: Box = { x: 56, y: 280, w: 1088, h: 280 };
export const COMPARE_ART_A: Box = { x: 56, y: 250, w: 500, h: 290 };
export const COMPARE_ART_B: Box = { x: 644, y: 250, w: 500, h: 290 };

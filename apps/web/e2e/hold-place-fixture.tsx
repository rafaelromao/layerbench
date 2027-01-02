import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { useHoldPlace } from '../src/views/library/hold-place.js';

declare global {
  interface Window {
    /** Ranks the list again with no input of a reader's: card 9 goes three places up. */
    resort: () => void;
  }
}

/** A page tall enough to scroll, with the held card near its bottom, and a shell whose `main` the
 * test can put an alert beside. The body's margin is none and the page is zoomed, so the card's
 * place is a fraction of a pixel and the hold's rounding does not show through. */
function Fixture() {
  const card = useRef<HTMLElement>(null);
  const hold = useHoldPlace();
  return (
    <div id="shell">
      <main id="main">
        <div style={{ height: '1800.3px' }} />
        <article ref={card}>
          <button type="button" onClick={() => hold(card.current)}>
            Hold card
          </button>
        </article>
        <div style={{ height: '100px' }} />
      </main>
    </div>
  );
}

/** A list of cards that can be ranked again, under a spacer of 800 + `extra` pixels: the page's
 * height decides how the browser rounds the bottom of its scroll range. It is not zoomed: the test
 * scales the display instead. */
function List({ extra }: { extra: number }) {
  const hold = useHoldPlace();
  const [order, setOrder] = useState(() => Array.from({ length: 12 }, (_, i) => i));
  useEffect(() => {
    window.resort = () =>
      flushSync(() =>
        setOrder((was) => {
          const next = was.filter((id) => id !== 9);
          next.splice(6, 0, 9);
          return next;
        }),
      );
  }, []);
  return (
    <div id="shell">
      <main id="main">
        <div style={{ height: `${800 + extra}px` }} />
        {order.map((id) => (
          <article key={id} id={`card-${id}`} style={{ height: '100px' }}>
            <button type="button" onClick={(event) => hold(event.currentTarget.closest('article'))}>
              Hold card {id}
            </button>
          </article>
        ))}
      </main>
    </div>
  );
}

const extra = new URLSearchParams(window.location.search).get('list');
document.body.style.margin = '0';
if (extra === null) document.documentElement.style.zoom = '1.25';

createRoot(document.getElementById('root') as HTMLElement).render(
  extra === null ? <Fixture /> : <List extra={Number(extra)} />,
);

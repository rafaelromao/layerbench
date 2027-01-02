import { useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { useHoldPlace } from '../src/views/library/hold-place.js';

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

document.body.style.margin = '0';
document.documentElement.style.zoom = '1.25';

createRoot(document.getElementById('root') as HTMLElement).render(<Fixture />);

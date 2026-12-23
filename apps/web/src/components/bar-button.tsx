import type { ReactNode } from 'react';

/**
 * The buttons of the bar over Analyze and Compare are alike at every width: as tall as each other,
 * and never narrower than they are tall, so the shortest word or an icon alone is a square a finger
 * can hit. `--size` is the height daisyUI gives the button. Its words keep to one line, so a bar
 * knows the room its buttons need.
 */
const SHAPE = 'btn btn-sm min-w-(--size) shrink-0 whitespace-nowrap';

/** One that says its words at every width, set closer on a phone. */
export const BAR_BUTTON = `${SHAPE} btn-outline max-sm:px-2`;

/** The same, filled: the one to press next, as Save is while there are edits to keep. */
export const BAR_BUTTON_NEXT = `${SHAPE} btn-primary max-sm:px-2`;

/** One that is an icon in a square on a phone, and its words wider: see `IconOrWords`. */
export const BAR_ICON_BUTTON = `${SHAPE} btn-outline max-sm:btn-square`;

/**
 * What a `BAR_ICON_BUTTON` shows: its icon on a phone, its words wider. The icon is given as its
 * drawing, on a grid of 24, and takes one stroke here in the colour of the text, so the icons weigh
 * the same side by side. The button carries the name.
 */
export function IconOrWords({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <>
      <svg
        aria-hidden="true"
        className="size-5 shrink-0 sm:hidden"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {icon}
      </svg>
      <span className="max-sm:hidden">{children}</span>
    </>
  );
}

/** Settings as a button of the bar, for `SettingsDialog`: a gear on a phone. */
export const BAR_SETTINGS = {
  className: BAR_ICON_BUTTON,
  face: (
    <IconOrWords
      icon={
        <>
          <circle cx="12" cy="12" r="3" />
          <path d="M10.3 4.9L10.5 2.4L13.5 2.4L13.7 4.9L15.8 5.8L17.8 4.2L19.8 6.2L18.2 8.2L19.1 10.3L21.6 10.5L21.6 13.5L19.1 13.7L18.2 15.8L19.8 17.8L17.8 19.8L15.8 18.2L13.7 19.1L13.5 21.6L10.5 21.6L10.3 19.1L8.2 18.2L6.2 19.8L4.2 17.8L5.8 15.8L4.9 13.7L2.4 13.5L2.4 10.5L4.9 10.3L5.8 8.2L4.2 6.2L6.2 4.2L8.2 5.8Z" />
        </>
      }
    >
      Settings
    </IconOrWords>
  ),
};

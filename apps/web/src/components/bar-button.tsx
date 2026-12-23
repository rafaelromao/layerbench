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

/** The drawings of the icons, on a grid of 24: one stroke, so they weigh the same side by side. */
const ICONS = {
  plus: <path d="M12 5v14M5 12h14" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M10.3 4.9L10.5 2.4L13.5 2.4L13.7 4.9L15.8 5.8L17.8 4.2L19.8 6.2L18.2 8.2L19.1 10.3L21.6 10.5L21.6 13.5L19.1 13.7L18.2 15.8L19.8 17.8L17.8 19.8L15.8 18.2L13.7 19.1L13.5 21.6L10.5 21.6L10.3 19.1L8.2 18.2L6.2 19.8L4.2 17.8L5.8 15.8L4.9 13.7L2.4 13.5L2.4 10.5L4.9 10.3L5.8 8.2L4.2 6.2L6.2 4.2L8.2 5.8Z" />
    </>
  ),
  swap: <path d="M4 8h16m-4-4 4 4-4 4M20 16H4m4-4-4 4 4 4" />,
  share: (
    <>
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4" />
    </>
  ),
};

export type IconName = keyof typeof ICONS;

/** An icon in the colour of the text around it. The button it is on carries the name. */
export function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      data-icon={name}
      className={`size-5 shrink-0 ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICONS[name]}
    </svg>
  );
}

/** What a `BAR_ICON_BUTTON` shows: the icon on a phone, the words wider. */
export function IconOrWords({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <>
      <Icon name={icon} className="sm:hidden" />
      <span className="max-sm:hidden">{children}</span>
    </>
  );
}

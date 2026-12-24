import { humanBand, type RuleResult } from '@layerbench/core';
import { type HelpTopic, helpHref } from '../guide/help.js';
import { qualityBadge } from './format.js';

/**
 * The two numbers a layout is judged by first, and sorted by wherever layouts are listed:
 * Effort as the rule set scores it, and same-finger bigrams.
 */
export const HEADLINE_IDS = ['effort', 'sfb'] as const;

/** The metrics shown above the fold: the headline pair, then the rest in a fixed order. */
export const SUMMARY_IDS = [
  ...HEADLINE_IDS,
  'sfs',
  'lsb',
  'fsb',
  'hsb',
  'alternation',
  'rolls',
  'roll_in',
  'roll_out',
  'onehand',
  'redirect',
  'pinky_off',
  'hand_balance',
  'total_hand_balance',
  'layer_taps_per_100',
  'extra_keystrokes',
];

/** The numbers a selected key shows its part of first; the rest are one tap away. */
export const KEY_STATS_IDS = [
  ...HEADLINE_IDS,
  'sfs',
  'lsb',
  'fsb',
  'hsb',
  'alternation',
  'rolls',
  'redirect',
  'pinky_off',
  'finger_travel',
  'layer_taps_per_100',
];

/**
 * A band's name on a pill, coloured by whether it is good. Given the part of the guide that
 * explains the ruler it was read on, the pill is a link to it: Effort and SFB, the two numbers a
 * layout is ranked by, say how they are rated. It opens in a new tab, as a "?" does.
 */
export function BandBadge({ band, ruler }: { band: RuleResult['band']; ruler?: HelpTopic }) {
  if (!band.label) return null;
  const name = humanBand(band.label);
  const look = `lb-band badge badge-xs ${qualityBadge(band)}`;
  if (!ruler) return <span className={look}>{name}</span>;
  return (
    <a
      href={helpHref(ruler)}
      target="_blank"
      rel="noopener"
      className={`${look} lb-band-link`}
      aria-label={`${name}: how it is rated, ${ruler.topic} (opens in a new tab)`}
      title={`How it is rated: ${ruler.topic}`}
    >
      {name}
    </a>
  );
}

/** Whether a metric is one of the two a layout is judged by, whose badge leads to its ruler. */
export function isHeadline(id: string): boolean {
  return (HEADLINE_IDS as readonly string[]).includes(id);
}

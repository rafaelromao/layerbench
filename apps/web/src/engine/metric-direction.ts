/**
 * Metrics where a bigger number is the better one. Everything else reads the other way, so a
 * negative delta is an improvement.
 */
export const HIGHER_IS_BETTER = new Set([
  'alternation',
  'rolls',
  'roll_in',
  'roll_out',
  'onehand_in',
  'onehand_out',
  'onehand',
  'in_out_ratio',
  'home_row',
  'adaptive_hit_rate',
]);

import type { Unit } from '@layerbench/core';

/** Numbers are read side by side down a column, so every unit has one fixed shape. */
export function formatValue(value: number | null | undefined, unit: Unit): string {
  if (value === null || value === undefined) return '–';
  switch (unit) {
    case 'percent':
      return `${value.toFixed(2)}%`;
    case 'distance':
      return `${value.toFixed(2)}U`;
    case 'effort':
      // Two places, as cyanophage prints it, so the numbers read the same side by side.
      return value.toFixed(2);
    case 'count':
      return value.toFixed(0);
    default:
      return value.toFixed(2);
  }
}

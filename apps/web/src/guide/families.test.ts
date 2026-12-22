import { beforeAll, describe, expect, it } from 'vitest';
import { METRIC_FAMILIES } from '../components/FamilyFilter.js';
import { guidePage } from './pages.js';

/** The guide's "Every other number", up to its first subsection. */
let section = '';

beforeAll(async () => {
  const analyzing = await guidePage('analyzing')!.load();
  const start = analyzing.indexOf('## Every other number\n');
  expect(start).toBeGreaterThanOrEqual(0);
  const next = analyzing.slice(start + 3).search(/\n#{2,3} /);
  section = analyzing.slice(start, next < 0 ? undefined : start + 3 + next);
});

describe('the guide on the groups of numbers', () => {
  it('lists the groups Analyze draws, in their order', () => {
    const groups = section
      .split('\n')
      .map((line) => /^\| ([A-Z][a-z]+) \| /.exec(line)?.[1])
      .filter((group) => group !== undefined && group !== 'Group');
    expect(groups).toEqual(METRIC_FAMILIES.map(([, title]) => title));
  });

  it('says Other shows only where a number belongs to it, and what All covers', () => {
    const show = section.split('\n\n').find((p) => p.startsWith('The **Show** checkboxes')) ?? '';
    const words = show.replace(/\s+/g, ' ');
    expect(words).toContain(
      '**Other** has a checkbox, and in **Analyze** a group, only where a number belongs to it',
    );
    expect(words).toContain('**All** covers the checkboxes on show');
  });
});

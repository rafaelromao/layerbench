import { readFileSync } from 'node:fs';
import { constants, deflateRawSync } from 'node:zlib';
import { it } from 'vitest';
import { goldenPath } from './paths.js';
import { buildGoldenReport, goldenMatrix, goldenName } from './report.js';

// Temporary diagnostic: export exactly the generated reports through CI logs for review.
it('exports changed generated reports', () => {
  for (const c of goldenMatrix()) {
    const name = goldenName(c);
    const old = readFileSync(goldenPath(name), 'utf8');
    const report = buildGoldenReport(c);
    const next = JSON.stringify(report);
    if (old === next) continue;
    const encoded = deflateRawSync(next, { strategy: constants.Z_FIXED }).toString('base64');
    const chunks = encoded.match(/.{1,6000}/g) ?? [];
    for (const [i, chunk] of chunks.entries()) {
      console.log(`LB253_REPORT ${name} ${i} ${chunks.length} ${chunk}`);
    }
  }
}, 60_000);

import { describe, expect, it } from 'vitest';
import { EVENT_TIERS } from './events.js';

describe('analytics event tiers', () => {
  it('keeps essential measurement limited to the proposed bounded counts', () => {
    expect(
      Object.entries(EVENT_TIERS)
        .filter(([, tier]) => tier === 'essential')
        .map(([name]) => name),
    ).toEqual(['landing_opened', 'app_opened', 'feature_opened']);
    expect(
      Object.entries(EVENT_TIERS)
        .filter(([, tier]) => tier === 'optional')
        .map(([name]) => name),
    ).toEqual([
      'page_loaded',
      'layout_opened',
      'layout_created',
      'layout_saved',
      'layout_imported',
      'layout_exported',
      'analysis_completed',
      'comparison_opened',
      'rules_customized',
      'corpus_selected',
      'share_created',
      'share_opened',
      'github_signin_completed',
      'community_layout_submitted',
      'operation_failed',
      'landing_cta_clicked',
    ]);
  });
});

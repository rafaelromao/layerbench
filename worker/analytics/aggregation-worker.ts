import { type AggregateEnv, aggregateRecentDays, RUNS_PER_NIGHT } from './aggregate.js';

// Scheduled only: no public fetch handler, and no credentials in the ingestion Worker.
export default {
  scheduled(controller: { scheduledTime: number }, env: AggregateEnv) {
    if (env.AGGREGATION_ENABLED === 'true' && !env.FIRST_COMPLETE_DAY)
      throw Error('Set first complete day before aggregation');
    // The cron fires on RUNS_PER_NIGHT consecutive minutes, so each run has its own remainder.
    const run = Math.floor(controller.scheduledTime / 60_000) % RUNS_PER_NIGHT;
    return aggregateRecentDays(env, controller.scheduledTime, run);
  },
};

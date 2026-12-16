import { type AggregateEnv, aggregateRecentDays, RUNS_PER_NIGHT } from './aggregate.js';
import { aggregateWebTraffic, type TrafficEnv, trafficConfigured } from './web-traffic.js';

// Scheduled only: no public fetch handler, and no credentials in the ingestion Worker.
export default {
  scheduled(controller: { scheduledTime: number }, env: AggregateEnv & TrafficEnv) {
    if (env.AGGREGATION_ENABLED === 'true' && !env.FIRST_COMPLETE_DAY)
      throw Error('Set first complete day before aggregation');
    // The cron fires on consecutive minutes, so each run has its own remainder: the first
    // RUNS_PER_NIGHT reconcile events, one day each, and the next ones the page views of one day.
    const runs = trafficConfigured(env) ? 2 * RUNS_PER_NIGHT : RUNS_PER_NIGHT;
    const slot = Math.floor(controller.scheduledTime / 60_000) % runs;
    return slot < RUNS_PER_NIGHT
      ? aggregateRecentDays(env, controller.scheduledTime, slot)
      : aggregateWebTraffic(env, controller.scheduledTime, slot - RUNS_PER_NIGHT);
  },
};

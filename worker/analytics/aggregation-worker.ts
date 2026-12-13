import { type AggregateEnv, aggregateRecentDays } from './aggregate.js';

// Scheduled only: no public fetch handler, and no credentials in the ingestion Worker.
export default {
  scheduled(controller: { scheduledTime: number }, env: AggregateEnv) {
    if (env.AGGREGATION_ENABLED === 'true' && !env.FIRST_COMPLETE_DAY)
      throw Error('Set first complete day before aggregation');
    return aggregateRecentDays(env, controller.scheduledTime);
  },
};

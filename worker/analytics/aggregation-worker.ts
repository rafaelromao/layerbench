import { type AggregateEnv, aggregateRecentDays } from './aggregate.js';

// Scheduled only: no public fetch handler, and no credentials in the ingestion Worker.
export default {
  scheduled(controller: { scheduledTime: number }, env: AggregateEnv) {
    return aggregateRecentDays(env, controller.scheduledTime);
  },
};

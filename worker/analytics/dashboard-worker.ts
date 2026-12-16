import { type DashboardEnv, handleDashboard } from './dashboard.js';

// Private, read-only operator dashboard: token protected and disabled unless explicitly enabled.
export default {
  fetch(request: Request, env: DashboardEnv) {
    return handleDashboard(request, env);
  },
};

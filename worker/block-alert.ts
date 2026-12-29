import { REPOSITORY_URL } from '../apps/web/src/contract/deployment.js';

/**
 * One email to the owner when sharing trips its hard block (README → Hard block), and one a UTC
 * day when creation reaches the day's limit (README → Daily creation limit). Everything here is
 * optional configuration: with no binding, destination or sender the Worker does nothing, and a
 * send that fails is dropped. The message carries only the reason, the time and a link to the
 * runbook: no payloads, account IDs, tokens, IPs or reader identities.
 */
export interface BlockAlertEnv {
  /** A `send_email` binding. */
  BLOCK_ALERT?: {
    send(message: { to: string; from: string; subject: string; text: string }): Promise<unknown>;
  };
  /** The verified destination address. */
  BLOCK_ALERT_TO?: string;
  /** A sender address on an Email Service domain (Email Routing-only domains work as legacy). */
  BLOCK_ALERT_FROM?: string;
}

const runbook = `${REPOSITORY_URL}/blob/main/worker/README.md`;
export const unblockSteps = `${runbook}#hard-block`;
export const dailyLimitSteps = `${runbook}#daily-creation-limit`;

export function blockAlertMessage(reason: string, at: number) {
  const when = new Date(at * 1000).toISOString();
  if (reason === 'daily-limit')
    return {
      subject: 'LayerBench snapshot sharing reached its daily limit',
      text: [
        'Snapshot sharing reached its limit of new links for the UTC day. It refuses new links until 00:00 UTC and keeps opening the links that exist.',
        '',
        `Reason: ${reason}`,
        `Reached at: ${when}`,
        '',
        `To find the accounts behind it, follow the steps in ${dailyLimitSteps}`,
      ].join('\n'),
    };
  return {
    subject: `LayerBench snapshot sharing blocked: ${reason}`,
    text: [
      'Snapshot sharing tripped its hard block and refuses every creation and resolution.',
      '',
      `Reason: ${reason}`,
      `Blocked at: ${when}`,
      '',
      `To investigate and clear the block, follow the steps in ${unblockSteps}`,
    ].join('\n'),
  };
}

/** Never throws, so a failed or unconfigured send cannot change the request or the block. */
export async function sendBlockAlert(
  env: BlockAlertEnv,
  reason: string,
  at: number,
): Promise<void> {
  const { BLOCK_ALERT: binding, BLOCK_ALERT_TO: to, BLOCK_ALERT_FROM: from } = env;
  if (!binding || !to || !from) return;
  try {
    await binding.send({ to, from, ...blockAlertMessage(reason, at) });
  } catch {
    // The answer and any block stand whether or not the owner was told.
  }
}

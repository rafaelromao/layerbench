/**
 * One email to the owner when sharing trips its hard block (README → Hard block). Everything
 * here is optional configuration: with no binding, destination or sender the Worker does
 * nothing, and a send that fails is dropped. The message carries only the reason, the time and
 * a link to the unblock steps: no payloads, account IDs, tokens, IPs or reader identities.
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

export const unblockSteps =
  'https://github.com/rafaelromao/layerbench/blob/main/worker/README.md#hard-block';

export function blockAlertMessage(reason: string, blockedAt: number) {
  const when = new Date(blockedAt * 1000).toISOString();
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
  blockedAt: number,
): Promise<void> {
  const { BLOCK_ALERT: binding, BLOCK_ALERT_TO: to, BLOCK_ALERT_FROM: from } = env;
  if (!binding || !to || !from) return;
  try {
    await binding.send({ to, from, ...blockAlertMessage(reason, blockedAt) });
  } catch {
    // The block stands whether or not the owner was told.
  }
}

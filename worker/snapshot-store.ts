interface Statement {
  bind(...values: (string | number)[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
}

export interface SnapshotDb {
  prepare(sql: string): Statement;
  batch<T>(statements: Statement[]): Promise<{ results: T[] }[]>;
}

const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const accountDailyLimit = 10;
const globalDailyLimit = 100;
const activeLimit = 2_500;
const payloadLimit = 96 * 1024 * 1024;
const lifetimeLimit = 1_000_000;
const dailyAccessLimit = 4_000;
const dayMs = 86_400_000;
const cleanupBatchSize = 500;

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const id = Array.from(bytes, (byte) => (byte < 248 ? alphabet[byte % 62] : ''))
    .join('')
    .slice(0, 6);
  if (id.length !== 6) throw new Error('Not enough random bytes');
  return id;
}

/**
 * A recorded block that stops creation and resolution: any but `daily-limit`, which only earlier
 * versions record and which this one leaves to the day's counter (README → Daily creation limit).
 * `IS NOT` keeps a block with no reason, set by hand, a stop. The columns are the budget row's,
 * unqualified: no other table the queries read has them.
 */
const stopped = `(blocked_at IS NOT NULL AND block_reason IS NOT 'daily-limit')`;

// Reuse the admission decision for the insert and for classifying a refusal. The batch is
// transactional. The trigger counts only successful inserts.
const gate = `
  WITH attempt(account_id, request_key, target_bytes, day) AS
    (VALUES (?1, ?2, ?3, unixepoch() / 86400)),
  gate AS (
    SELECT s.id, s.target, day, creates,
      CASE
        WHEN ${stopped} THEN 'blocked'
        WHEN s.id IS NOT NULL THEN 'replay'
        WHEN (SELECT count(*) FROM snapshots
              WHERE account_id = attempt.account_id AND created_day = day) >= ${accountDailyLimit}
          THEN 'account-quota'
        -- Capacity first: a request that meets both still stops everything.
        WHEN active >= ${activeLimit} OR payload_bytes + target_bytes > ${payloadLimit}
          OR issued >= ${lifetimeLimit}
          THEN 'capacity'
        WHEN create_day = day AND creates >= ${globalDailyLimit} THEN 'daily-limit'
        ELSE 'candidate'
      END AS status
    FROM snapshot_budget CROSS JOIN attempt
    LEFT JOIN snapshots s
      ON s.account_id = attempt.account_id AND s.request_key = attempt.request_key
    WHERE singleton = 1
  )
`;

type Creation =
  | { status: 'created' | 'replay'; id: string }
  | { status: 'account-quota' | 'daily-limit' | 'blocked' | 'key-conflict' | 'unavailable' };

interface CreationRow {
  id: string | null;
  target: string | null;
  status: 'blocked' | 'replay' | 'account-quota' | 'daily-limit' | 'capacity' | 'candidate';
  /** The day's creations, read after this request's insert when it made one. */
  creates: number;
  now: number;
}

/**
 * Tells the operator, for a service with a couple of users a day (README): once when a hard block
 * is recorded (`capacity`, `access-limit`), which stops creation and resolution until the owner
 * clears it, and once a UTC day when creation reaches the day's limit (`daily-limit`), which
 * refuses only new links, until the next UTC day.
 */
export type OnAlert = (reason: string, at: number) => void;

function alert(onAlert: OnAlert | undefined, reason: string, at: number) {
  try {
    onAlert?.(reason, at);
  } catch {
    // A notification never changes the answer or the block.
  }
}

export async function tripBlock(db: SnapshotDb, reason: string, onAlert?: OnAlert): Promise<void> {
  // RETURNING makes the one request that moves the row from unblocked to blocked the only one
  // that sees a row back, so it alone reports the block, under concurrent requests too.
  const { results } = await db
    .prepare(
      `UPDATE snapshot_budget SET blocked_at = unixepoch(), block_reason = ?
       WHERE singleton = 1 AND NOT ${stopped} RETURNING blocked_at`,
    )
    .bind(reason)
    .all<{ blocked_at: number }>();
  const row = results[0];
  if (row) alert(onAlert, reason, row.blocked_at);
}

export async function createSnapshot(
  db: SnapshotDb,
  account: number,
  key: string,
  target: string,
  onAlert?: OnAlert,
): Promise<Creation> {
  // Try at most three independent IDs in the same statement as admission. A collision does not
  // repeat quota reads or spend a write; the primary key still guards against reassignment.
  // The validated target is printable ASCII. Bind its byte count to both gates, but send
  // the payload across the D1 boundary only once, for the insert.
  const bytes = target.length;
  const [inserted, checked] = await db.batch<CreationRow>([
    db
      .prepare(
        `${gate},
         candidates(id, priority) AS (VALUES (?4, 1), (?5, 2), (?6, 3))
         INSERT INTO snapshots (id, target, account_id, request_key, created_day)
         SELECT candidates.id, ?7, ?1, ?2, day FROM gate CROSS JOIN candidates
         WHERE status = 'candidate'
           AND NOT EXISTS (SELECT 1 FROM snapshots WHERE id = candidates.id)
         ORDER BY priority LIMIT 1
         ON CONFLICT(id) DO NOTHING RETURNING id`,
      )
      .bind(account, key, bytes, randomId(), randomId(), randomId(), target),
    db
      .prepare(`${gate} SELECT id, target, status, creates, unixepoch() AS now FROM gate`)
      .bind(account, key, bytes),
  ]);
  const id = inserted?.results[0]?.id;
  const matching = checked?.results[0];
  if (id) {
    // The batch is one transaction, so the check reads the day's count after this insert: only
    // the insert that reached the limit leaves it there, once a UTC day.
    if (matching?.creates === globalDailyLimit) alert(onAlert, 'daily-limit', matching.now);
    return { status: 'created', id };
  }
  if (!matching) return { status: 'unavailable' };
  if (matching.status === 'replay' && matching.id) {
    return matching.target === target
      ? { status: 'replay', id: matching.id }
      : { status: 'key-conflict' };
  }
  // The gate looks a key up before it counts, so either refusal means this key made nothing.
  if (
    matching.status === 'account-quota' ||
    matching.status === 'daily-limit' ||
    matching.status === 'blocked'
  )
    return { status: matching.status };
  if (matching.status === 'capacity') {
    // The refusal stands even if recording the block fails; the next request records it.
    await tripBlock(db, matching.status, onAlert).catch(() => {});
    return { status: 'blocked' };
  }
  return { status: 'unavailable' };
}

interface OpenRow {
  target: string | null;
  recorded: 0 | 1;
  blocked: number | null;
}

const dayInSql = '(unixepoch() / 86400)';
// The budget row always answers, so a block is seen even for an unknown ID.
const lookup = `SELECT s.target AS target, coalesce(s.access_day >= ${dayInSql}, 0) AS recorded,
                       iif(${stopped}, blocked_at, NULL) AS blocked
                FROM snapshot_budget b
                LEFT JOIN snapshots s ON s.id = ? AND s.target IS NOT NULL
                WHERE b.singleton = 1`;

type Resolution = { target: string } | { error: 'not-found' | 'blocked' | 'unavailable' };

export async function openSnapshot(
  db: SnapshotDb,
  id: string,
  onAlert?: OnAlert,
): Promise<Resolution> {
  const existing = await db.prepare(lookup).bind(id).first<OpenRow>();
  if (!existing) return { error: 'unavailable' };
  if (existing.blocked !== null) return { error: 'blocked' };
  if (existing.target === null) return { error: 'not-found' };
  if (existing.recorded) return { target: existing.target };

  // A cold link only resolves if its access commits. Both this batch and each sweep statement
  // run on the primary, so a sweep cannot clear an access that has just succeeded.
  const [, checked] = await db.batch<OpenRow>([
    db
      .prepare(
        `UPDATE snapshots SET access_day = ${dayInSql}
         WHERE id = ? AND target IS NOT NULL AND coalesce(access_day, 0) < ${dayInSql}
           AND EXISTS (SELECT 1 FROM snapshot_budget WHERE singleton = 1
                       AND (access_day < ${dayInSql} OR accesses < ${dailyAccessLimit}))`,
      )
      .bind(id),
    db.prepare(lookup).bind(id),
  ]);
  const row = checked?.results[0];
  if (!row || row.target === null) return { error: 'not-found' };
  if (row.recorded) return { target: row.target };
  // Only the daily access limit refuses a cold link's first access: block sharing.
  await tripBlock(db, 'access-limit', onAlert).catch(() => {});
  return { error: 'blocked' };
}

export async function expireSnapshots(db: SnapshotDb, scheduledTime: number): Promise<void> {
  const cutoff = Math.floor(scheduledTime / dayMs) - 365;
  for (let batch = 0; batch < activeLimit / cleanupBatchSize; batch++) {
    const { results } = await db
      .prepare(
        `UPDATE snapshots
         SET target = NULL, account_id = NULL, request_key = NULL,
             created_day = NULL, access_day = NULL
         WHERE id IN (
           SELECT id FROM snapshots
           WHERE target IS NOT NULL AND coalesce(access_day, created_day) < ?
           ORDER BY coalesce(access_day, created_day) LIMIT ${cleanupBatchSize}
         )
         RETURNING id`,
      )
      .bind(cutoff)
      .all<{ id: string }>();
    if (results.length < cleanupBatchSize) return;
  }
}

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

// Reuse the admission decision for the insert and for classifying a refusal. The batch is
// transactional. The trigger counts only successful inserts.
const gate = `
  WITH attempt(account_id, request_key, target_bytes, day) AS
    (VALUES (?1, ?2, length(?3), unixepoch() / 86400)),
  gate AS (
    SELECT s.id, s.target, day,
      CASE
        WHEN s.id IS NOT NULL THEN 'replay'
        WHEN (SELECT count(*) FROM snapshots
              WHERE account_id = attempt.account_id AND created_day = day) >= ${accountDailyLimit}
          THEN 'account-quota'
        WHEN (create_day = day AND creates >= ${globalDailyLimit})
          OR active >= ${activeLimit} OR payload_bytes + target_bytes > ${payloadLimit}
          OR issued >= ${lifetimeLimit}
          THEN 'global-capacity'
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
  | { status: 'account-quota' | 'global-capacity' | 'key-conflict' | 'unavailable' };

interface CreationRow {
  id: string | null;
  target: string | null;
  status: 'replay' | 'account-quota' | 'global-capacity' | 'candidate';
}

export async function createSnapshot(
  db: SnapshotDb,
  account: number,
  key: string,
  target: string,
): Promise<Creation> {
  // Try at most three independent IDs in the same statement as admission. A collision does not
  // repeat quota reads or spend a write; the primary key still guards against reassignment.
  const [inserted, checked] = await db.batch<CreationRow>([
    db
      .prepare(
        `${gate},
         candidates(id, priority) AS (VALUES (?4, 1), (?5, 2), (?6, 3))
         INSERT INTO snapshots (id, target, account_id, request_key, created_day)
         SELECT candidates.id, ?3, ?1, ?2, day FROM gate CROSS JOIN candidates
         WHERE status = 'candidate'
           AND NOT EXISTS (SELECT 1 FROM snapshots WHERE id = candidates.id)
         ORDER BY priority LIMIT 1
         ON CONFLICT(id) DO NOTHING RETURNING id`,
      )
      .bind(account, key, target, randomId(), randomId(), randomId()),
    db.prepare(`${gate} SELECT id, target, status FROM gate`).bind(account, key, target),
  ]);
  const id = inserted?.results[0]?.id;
  if (id) return { status: 'created', id };
  const matching = checked?.results[0];
  if (!matching) return { status: 'unavailable' };
  if (matching.status === 'replay' && matching.id) {
    return matching.target === target
      ? { status: 'replay', id: matching.id }
      : { status: 'key-conflict' };
  }
  if (matching.status === 'account-quota' || matching.status === 'global-capacity')
    return { status: matching.status };
  return { status: 'unavailable' };
}

interface OpenRow {
  target: string;
  recorded: 0 | 1;
}

const dayInSql = '(unixepoch() / 86400)';
const lookup = `SELECT target, coalesce(access_day >= ${dayInSql}, 0) AS recorded
                FROM snapshots WHERE id = ? AND target IS NOT NULL`;

type Resolution = { target: string } | { error: 'not-found' | 'unavailable' };

export async function openSnapshot(db: SnapshotDb, id: string): Promise<Resolution> {
  const existing = await db.prepare(lookup).bind(id).first<OpenRow>();
  if (!existing) return { error: 'not-found' };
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
  if (!row) return { error: 'not-found' };
  return row.recorded ? { target: row.target } : { error: 'unavailable' };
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

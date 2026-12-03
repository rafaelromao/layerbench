interface Statement {
  bind(...values: (string | number)[]): Statement;
  first<T>(): Promise<T | null>;
}

export interface SnapshotDb {
  prepare(sql: string): Statement;
  batch<T>(statements: Statement[]): Promise<{ results: T[] }[]>;
}

const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const maxAttempts = 3;
const accountDailyLimit = 10;
const globalDailyLimit = 100;
const activeLimit = 2_500;
const payloadLimit = 125 * 1024 * 1024;
const lifetimeLimit = 1_000_000;

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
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
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const id = randomId();
    const [inserted, checked] = await db.batch<CreationRow>([
      db
        .prepare(
          `${gate}
           INSERT INTO snapshots (id, target, account_id, request_key, created_day)
           SELECT ?4, ?3, ?1, ?2, day FROM gate WHERE status = 'candidate'
           ON CONFLICT(id) DO NOTHING RETURNING id`,
        )
        .bind(account, key, target, id),
      db.prepare(`${gate} SELECT id, target, status FROM gate`).bind(account, key, target),
    ]);
    if (inserted?.results[0]?.id) return { status: 'created', id };
    const matching = checked?.results[0];
    if (!matching) return { status: 'unavailable' };
    if (matching.status === 'replay' && matching.id) {
      return matching.target === target
        ? { status: 'replay', id: matching.id }
        : { status: 'key-conflict' };
    }
    if (matching.status === 'account-quota' || matching.status === 'global-capacity')
      return { status: matching.status };
  }
  return { status: 'unavailable' };
}

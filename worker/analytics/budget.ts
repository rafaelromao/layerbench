export interface Budget {
  prepare(sql: string): { bind(site: string): { first(): Promise<{ batches: number } | null> } };
}

// D1 executes this as one atomic statement across all locations. Refused attempts do
// not increase the counter. It cannot cap HTTP requests already charged by Cloudflare.
export const RESERVE = `INSERT INTO ingestion_budget(day, site, batches) VALUES(date('now'), ?, 1)
  ON CONFLICT(day,site) DO UPDATE SET batches=batches+1 WHERE batches<1000
  RETURNING batches`;

export async function reserve(db: Budget, site: string) {
  const row = await db.prepare(RESERVE).bind(site).first();
  return row?.batches ?? 0;
}

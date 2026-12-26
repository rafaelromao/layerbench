/** A Workers Rate Limiting binding: whether one more call for `key` is within its limit. */
export interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

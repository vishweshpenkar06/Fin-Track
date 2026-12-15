import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { rateLimit } from '@/lib/db/schema'

/** Fixed-window bucket start (ms epoch) for a given window size. Pure — unit-tested. */
export function windowStartFor(now: number, windowMs: number): number {
  return Math.floor(now / windowMs) * windowMs
}

export interface RateLimitResult {
  allowed: boolean
  remaining: number
}

/**
 * DB-backed fixed-window limiter (Sprint 02). Counts one hit per call.
 * - `failOpen: true` (default): DB errors allow the request (auth paths).
 * - `failOpen: false`: DB errors block (Pro-code path — guessing must stay hard).
 */
export async function hitRateLimit(
  key: string,
  max: number,
  windowMs: number,
  opts: { failOpen?: boolean } = {}
): Promise<RateLimitResult> {
  const failOpen = opts.failOpen ?? true
  const windowStart = windowStartFor(Date.now(), windowMs)
  try {
    const [row] = await db
      .insert(rateLimit)
      .values({ key, windowStart, count: 1, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: rateLimit.key,
        set: {
          count: sql`CASE WHEN ${rateLimit.windowStart} = ${windowStart} THEN ${rateLimit.count} + 1 ELSE 1 END`,
          windowStart,
          updatedAt: new Date(),
        },
      })
      .returning({ count: rateLimit.count })
    const count = row?.count ?? 1
    return { allowed: count <= max, remaining: Math.max(0, max - count) }
  } catch (error) {
    console.error('Rate limit check failed:', error)
    return failOpen ? { allowed: true, remaining: max } : { allowed: false, remaining: 0 }
  }
}

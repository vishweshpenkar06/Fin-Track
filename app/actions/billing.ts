'use server'

import { createHash, timingSafeEqual } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { db } from '@/lib/db'
import { user } from '@/lib/db/schema'
import { getUserId } from '@/lib/auth-utils'
import { getUsageSummary } from '@/lib/billing/usage'
import { hitRateLimit } from '@/lib/rate-limit'

function hashesEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest()
  const hb = createHash('sha256').update(b).digest()
  return timingSafeEqual(ha, hb)
}

export async function getBillingUsage() {
  const userId = await getUserId()
  return getUsageSummary(userId)
}

export async function upgradeToPro(code: string) {
  const userId = await getUserId()

  // Sprint 02/05: constant-time compare + per-user lockout (5 attempts/hour).
  // Fail-closed: if the limiter DB is down, guessing stays blocked.
  const limit = await hitRateLimit(`pro-upgrade:${userId}`, 5, 60 * 60 * 1000, { failOpen: false })
  if (!limit.allowed) {
    throw new Error('Too many attempts. Try again later or contact the pilot organiser.')
  }

  const expected = process.env.PILOT_UPGRADE_CODE
  const allowed = expected
    ? hashesEqual(code.trim(), expected)
    : process.env.NODE_ENV !== 'production' && code.trim().toLowerCase() === 'pilot'

  if (!allowed) {
    console.warn(`Failed Pro upgrade attempt for user ${userId}`)
    throw new Error('Invalid upgrade code. Ask the pilot organiser for the code.')
  }

  await db
    .update(user)
    .set({ plan: 'pro', updatedAt: new Date() })
    .where(eq(user.id, userId))

  revalidatePath('/billing')
  revalidatePath('/import')
  revalidatePath('/household')
  revalidatePath('/privacy')
  return { plan: 'pro' }
}

export async function downgradeToFree() {
  const userId = await getUserId()

  await db
    .update(user)
    .set({ plan: 'free', updatedAt: new Date() })
    .where(eq(user.id, userId))

  revalidatePath('/billing')
  return { plan: 'free' }
}

'use server'

import { revalidatePath } from 'next/cache'
import { and, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { recurringSeries } from '@/lib/db/schema'
import { getUserId } from '@/lib/auth-utils'
import {
  getActiveRecurringSeries,
  getUpcomingBills,
  syncRecurringSeriesForUser,
} from '@/lib/ai/recurring-store'

export async function scanRecurring() {
  const userId = await getUserId()
  const detected = await syncRecurringSeriesForUser(userId)

  revalidatePath('/recurring')
  revalidatePath('/dashboard')

  return { detected: detected.length }
}

export async function getRecurringData() {
  const userId = await getUserId()
  const [series, upcoming] = await Promise.all([
    getActiveRecurringSeries(userId),
    getUpcomingBills(userId),
  ])

  return { series, ...upcoming }
}

export async function markRecurringInactive(id: string) {
  const userId = await getUserId()

  await db
    .update(recurringSeries)
    .set({ active: false, updatedAt: new Date() })
    .where(and(eq(recurringSeries.id, id), eq(recurringSeries.userId, userId)))

  revalidatePath('/recurring')
  revalidatePath('/dashboard')
}

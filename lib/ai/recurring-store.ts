import { and, eq, gte, inArray, lte, isNull, isNotNull } from 'drizzle-orm'
import { subYears } from 'date-fns'
import { db } from '@/lib/db'
import { expense, recurringSeries } from '@/lib/db/schema'
import { formatLocalDate } from '@/lib/date-utils'
import { daysUntil, detectRecurring, monthlyEquivalent, type DetectedRecurring } from './recurring'

export interface StoredRecurring {
  id: string
  merchantPattern: string
  category: string
  frequency: string
  averageAmount: number
  lastDate: string
  nextExpectedDate: string
  occurrences: number
  confidence: number
  monthlyAmount: number
  daysUntil: number
  dueSoon: boolean
}

export async function syncRecurringSeriesForUser(userId: string): Promise<DetectedRecurring[]> {
  const since = formatLocalDate(subYears(new Date(), 4))
  const rows = await db
    .select({
      id: expense.id,
      date: expense.date,
      amount: expense.amount,
      description: expense.description,
      category: expense.category,
    })
    .from(expense)
    .where(and(eq(expense.userId, userId), isNull(expense.deletedAt), gte(expense.date, since)))

  const transactions = rows.map((row) => ({
    id: row.id,
    date: row.date,
    amount: parseFloat(row.amount),
    description: row.description ?? row.category,
    category: row.category,
  }))

  const detected = detectRecurring(transactions)
  const now = new Date()

  // Sprint 06 Task 6.4: cluster identity includes an amount bucket so two
  // amount clusters under one merchant (Netflix 199 vs 649) coexist instead
  // of overwriting each other; dismissed series stay dismissed across syncs.
  const bucketFor = (amount: number) => Math.round(amount / 50) * 50
  const dismissedRows = await db
    .select({
      merchantPattern: recurringSeries.merchantPattern,
      frequency: recurringSeries.frequency,
      amountBucket: recurringSeries.amountBucket,
    })
    .from(recurringSeries)
    .where(and(eq(recurringSeries.userId, userId), isNotNull(recurringSeries.dismissedAt)))
  const dismissedKeys = new Set(
    dismissedRows.map((r) => `${r.merchantPattern}|${r.frequency}|${r.amountBucket}`)
  )

  await db
    .update(expense)
    .set({ isRecurring: false, recurringFrequency: null, updatedAt: now })
    .where(eq(expense.userId, userId))

  await db
    .update(recurringSeries)
    .set({ active: false, updatedAt: now })
    .where(eq(recurringSeries.userId, userId))

  for (const series of detected) {
    const amountBucket = bucketFor(series.averageAmount)
    if (dismissedKeys.has(`${series.merchantPattern}|${series.frequency}|${amountBucket}`)) {
      continue
    }
    await db
      .insert(recurringSeries)
      .values({
        id: crypto.randomUUID(),
        userId,
        merchantPattern: series.merchantPattern,
        category: series.category,
        frequency: series.frequency,
        averageAmount: series.averageAmount.toFixed(2),
        lastDate: series.lastDate,
        nextExpectedDate: series.nextExpectedDate,
        occurrences: series.occurrences,
        confidence: series.confidence,
        amountBucket,
        active: true,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [
          recurringSeries.userId,
          recurringSeries.merchantPattern,
          recurringSeries.frequency,
          recurringSeries.amountBucket,
        ],
        set: {
          category: series.category,
          frequency: series.frequency,
          averageAmount: series.averageAmount.toFixed(2),
          lastDate: series.lastDate,
          nextExpectedDate: series.nextExpectedDate,
          occurrences: series.occurrences,
          confidence: series.confidence,
          active: true,
          updatedAt: now,
        },
      })

    for (let index = 0; index < series.transactionIds.length; index += 250) {
      const chunk = series.transactionIds.slice(index, index + 250)
      if (chunk.length === 0) continue

      await db
        .update(expense)
        .set({ isRecurring: true, recurringFrequency: series.frequency, updatedAt: now })
        .where(and(eq(expense.userId, userId), inArray(expense.id, chunk)))
    }
  }

  return detected
}

function toStored(row: {
  id: string
  merchantPattern: string
  category: string
  frequency: string
  averageAmount: string
  lastDate: string
  nextExpectedDate: string
  occurrences: number
  confidence: number
}): StoredRecurring {
  const averageAmount = parseFloat(row.averageAmount)
  const frequency = row.frequency as 'weekly' | 'monthly' | 'yearly'
  const until = daysUntil(row.nextExpectedDate)

  return {
    ...row,
    averageAmount,
    monthlyAmount: Math.round(monthlyEquivalent(averageAmount, frequency) * 100) / 100,
    daysUntil: until,
    dueSoon: until >= 0 && until <= 3,
  }
}

export async function getActiveRecurringSeries(userId: string): Promise<StoredRecurring[]> {
  const rows = await db
    .select()
    .from(recurringSeries)
    .where(and(eq(recurringSeries.userId, userId), eq(recurringSeries.active, true)))
    .orderBy(recurringSeries.nextExpectedDate)

  return rows.map(toStored)
}

export async function getUpcomingBills(
  userId: string,
  withinDays = 30
): Promise<{ bills: StoredRecurring[]; monthlyTotal: number; dueSoon: StoredRecurring[] }> {
  const today = new Date()
  const end = new Date(today.getTime() + withinDays * 86400000)
  const start = new Date(today.getTime() - 45 * 86400000)

  const rows = await db
    .select()
    .from(recurringSeries)
    .where(
      and(
        eq(recurringSeries.userId, userId),
        eq(recurringSeries.active, true),
        gte(recurringSeries.nextExpectedDate, formatLocalDate(start)),
        lte(recurringSeries.nextExpectedDate, formatLocalDate(end))
      )
    )
    .orderBy(recurringSeries.nextExpectedDate)

  const allBillRows = await db
    .select()
    .from(recurringSeries)
    .where(and(eq(recurringSeries.userId, userId), eq(recurringSeries.active, true)))

  const monthlyTotal = allBillRows.reduce((sum, row) => {
    const frequency = row.frequency as 'weekly' | 'monthly' | 'yearly'
    return sum + monthlyEquivalent(parseFloat(row.averageAmount), frequency)
  }, 0)

  const bills = rows.map(toStored)

  return {
    bills,
    monthlyTotal: Math.round(monthlyTotal * 100) / 100,
    dueSoon: bills.filter((bill) => bill.dueSoon),
  }
}

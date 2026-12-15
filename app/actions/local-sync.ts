'use server'

import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { db } from '@/lib/db'
import { budget, expense } from '@/lib/db/schema'
import { getUserId } from '@/lib/auth-utils'
import { assertTransactionLimit, lockUserRow } from '@/lib/billing/usage'
import { incomingWins, isBlockedByTombstone } from '@/lib/local/conflict'
import { isoDate, isoMonth as month } from '@/lib/validation'

const amount = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/, 'Invalid amount')
  .refine((v) => parseFloat(v) > 0, 'Amount must be positive')
// isoDate/isoMonth imported from lib/validation (real calendar checks)

const mutationSchema = z.discriminatedUnion('entity', [
  z.object({
    entity: z.literal('expense'),
    operation: z.literal('upsert'),
    recordId: z.string().min(1),
    updatedAt: z.number().int().nonnegative(),
    payload: z.object({
      amount,
      category: z.string().min(1).max(50),
      description: z.string().max(500),
      date: isoDate,
      paymentMethod: z.string().max(50).optional(),
    }),
  }),
  z.object({
    entity: z.literal('expense'),
    operation: z.literal('delete'),
    recordId: z.string().min(1),
    updatedAt: z.number().int().nonnegative(),
    payload: z.record(z.string(), z.unknown()).optional(),
  }),
  z.object({
    entity: z.literal('budget'),
    operation: z.literal('upsert'),
    recordId: z.string().min(1),
    updatedAt: z.number().int().nonnegative(),
    payload: z.object({
      category: z.string().min(1).max(50),
      limit: amount,
      month,
      alerts: z.boolean().optional(),
    }),
  }),
  z.object({
    entity: z.literal('budget'),
    operation: z.literal('delete'),
    recordId: z.string().min(1),
    updatedAt: z.number().int().nonnegative(),
    payload: z.record(z.string(), z.unknown()).optional(),
  }),
])

export async function pushLocalMutations(
  rawItems: unknown
): Promise<{ applied: number; skipped: number; results: boolean[]; reasons: (string | null)[] }> {
  const userId = await getUserId()
  if (!Array.isArray(rawItems) || rawItems.length > 500) {
    throw new Error('Invalid local changes')
  }

  let applied = 0
  let skipped = 0
  // Per-item outcome, aligned with the input order. The client must only
  // drop queue entries the server actually applied — dropped-but-skipped
  // items vanish silently (e.g. over the monthly transaction limit).
  const results: boolean[] = []
  const reasons: (string | null)[] = []

  for (const raw of rawItems) {
    // Parse per item: one poisoned entry must not fail the whole batch.
    const parsed = mutationSchema.safeParse(raw)
    if (!parsed.success) {
      results.push(false)
      reasons.push('Invalid change format')
      skipped++
      continue
    }
    try {
      const outcome =
        parsed.data.entity === 'expense'
          ? await applyExpense(userId, parsed.data)
          : await applyBudget(userId, parsed.data)

      results.push(outcome.ok)
      reasons.push(outcome.ok ? null : outcome.reason ?? 'Skipped by server')
      if (outcome.ok) applied++
      else skipped++
    } catch (error) {
      console.error('Local mutation failed:', error)
      results.push(false)
      reasons.push(error instanceof Error ? error.message : 'Sync failed')
      skipped++
    }
  }

  revalidatePath('/expenses')
  revalidatePath('/budgets')
  revalidatePath('/dashboard')

  return { applied, skipped, results, reasons }
}

// Client timestamps are untrusted: a clock a year ahead would win every
// last-write-wins comparison forever. Clamp to now + small skew allowance.
function clampUpdatedAt(updatedAt: number): number {
  return Math.min(updatedAt, Date.now() + 5 * 60_000)
}

type ExpenseMutation = Extract<z.infer<typeof mutationSchema>, { entity: 'expense' }>
type BudgetMutation = Extract<z.infer<typeof mutationSchema>, { entity: 'budget' }>

type ApplyOutcome = { ok: boolean; reason?: string }

async function applyExpense(userId: string, item: ExpenseMutation): Promise<ApplyOutcome> {
  const [existing] = await db
    .select({
      id: expense.id,
      userId: expense.userId,
      updatedAt: expense.updatedAt,
      createdAt: expense.createdAt,
      deletedAt: expense.deletedAt,
    })
    .from(expense)
    .where(eq(expense.id, item.recordId))

  const updatedAt = clampUpdatedAt(item.updatedAt)
  if (existing && existing.userId !== userId) {
    return { ok: false, reason: 'This record belongs to another account' }
  }
  // Sprint 04 tombstone check: an offline edit older than the delete must
  // not resurrect the row.
  if (isBlockedByTombstone(updatedAt, existing?.deletedAt?.getTime())) {
    return { ok: false, reason: 'This expense was deleted on another device' }
  }
  if (existing && !incomingWins(updatedAt, existing.updatedAt.getTime())) {
    return { ok: false, reason: 'A newer version exists on the server' }
  }

  if (item.operation === 'delete') {
    if (existing && !existing.deletedAt) {
      await db
        .update(expense)
        .set({ deletedAt: new Date(updatedAt), updatedAt: new Date(updatedAt) })
        .where(eq(expense.id, item.recordId))
    }
    return { ok: true }
  }

  const values = {
    amount: item.payload.amount,
    category: item.payload.category,
    description: item.payload.description,
    date: item.payload.date,
    paymentMethod: item.payload.paymentMethod ?? 'cash',
    // A newer upsert resurrects a tombstoned row by clearing deletedAt.
    deletedAt: null,
    updatedAt: new Date(updatedAt),
  }

  if (existing) {
    await db.update(expense).set(values).where(eq(expense.id, item.recordId))
  } else {
    // Sprint 05: limit check + insert serialized per user (concurrent
    // offline flushes could otherwise both pass the cap).
    await db.transaction(async (tx) => {
      await lockUserRow(tx, userId)
      await assertTransactionLimit(userId, 1, tx)
      await tx.insert(expense).values({
        id: item.recordId,
        userId,
        ...values,
        createdAt: new Date(updatedAt),
      })
    })
  }

  return { ok: true }
}

async function applyBudget(userId: string, item: BudgetMutation): Promise<ApplyOutcome> {
  const [existing] = await db
    .select({
      id: budget.id,
      userId: budget.userId,
      updatedAt: budget.updatedAt,
      createdAt: budget.createdAt,
      deletedAt: budget.deletedAt,
    })
    .from(budget)
    .where(eq(budget.id, item.recordId))

  const updatedAt = clampUpdatedAt(item.updatedAt)
  if (existing && existing.userId !== userId) {
    return { ok: false, reason: 'This record belongs to another account' }
  }
  if (isBlockedByTombstone(updatedAt, existing?.deletedAt?.getTime())) {
    return { ok: false, reason: 'This budget was deleted on another device' }
  }
  if (existing && !incomingWins(updatedAt, existing.updatedAt.getTime())) {
    return { ok: false, reason: 'A newer version exists on the server' }
  }

  if (item.operation === 'delete') {
    if (existing && !existing.deletedAt) {
      await db
        .update(budget)
        .set({ deletedAt: new Date(updatedAt), updatedAt: new Date(updatedAt) })
        .where(eq(budget.id, item.recordId))
    }
    return { ok: true }
  }

  const values = {
    category: item.payload.category,
    limit: item.payload.limit,
    month: item.payload.month,
    alerts: item.payload.alerts ?? true,
    deletedAt: null,
    updatedAt: new Date(updatedAt),
  }

  if (existing) {
    await db.update(budget).set(values).where(eq(budget.id, item.recordId))
  } else {
    await db.insert(budget).values({
      id: item.recordId,
      userId,
      ...values,
      spent: '0',
      createdAt: new Date(updatedAt),
    })
  }

  return { ok: true }
}

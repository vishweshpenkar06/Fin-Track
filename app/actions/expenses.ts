'use server'

import { z } from 'zod'
import { db } from '@/lib/db'
import { expense } from '@/lib/db/schema'
import { and, eq, desc, gte, lte, isNull } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { CATEGORIES } from '@/lib/categories'
import { getUserId } from '@/lib/auth-utils'
import { formatLocalDate, getCurrentMonth } from '@/lib/date-utils'
import { endOfMonth, parseISO } from 'date-fns'
import { assertNewAccountAllowed, assertTransactionLimit, lockUserRow } from '@/lib/billing/usage'
import { upsertCategoryRule } from '@/lib/ai/user-rules'
import { isoDate } from '@/lib/validation'

const EXPENSE_CATEGORIES = CATEGORIES.filter(c => c !== 'Income') as unknown as [string, ...string[]]

const addExpenseSchema = z.object({
  amount: z.number().positive('Amount must be a positive number'),
  category: z.enum(EXPENSE_CATEGORIES, { message: 'Invalid category' }),
  description: z.string().max(500, 'Description must be 500 characters or fewer').optional(),
  date: isoDate,
  paymentMethod: z.string().max(50).optional(),
  receipt: z.string().max(2000).optional(),
})

const updateExpenseSchema = z.object({
  amount: z.number().positive('Amount must be a positive number').optional(),
  category: z.enum(EXPENSE_CATEGORIES, { message: 'Invalid category' }).optional(),
  description: z.string().max(500, 'Description must be 500 characters or fewer').optional(),
  date: isoDate.optional(),
  paymentMethod: z.string().max(50).optional(),
  receipt: z.string().max(2000).optional(),
})

export async function getExpenses(filters?: { category?: string; startDate?: string; endDate?: string }) {
  const userId = await getUserId()

  const conditions = [eq(expense.userId, userId), isNull(expense.deletedAt)]

  if (filters?.category) {
    conditions.push(eq(expense.category, filters.category))
  }

  if (filters?.startDate) {
    conditions.push(gte(expense.date, filters.startDate))
  }

  if (filters?.endDate) {
    conditions.push(lte(expense.date, filters.endDate))
  }

  return db
    .select()
    .from(expense)
    .where(and(...conditions))
    .orderBy(desc(expense.createdAt))
}

export async function addExpense(data: {
  amount: number
  category: string
  description?: string
  date: string
  paymentMethod?: string
  receipt?: string
}) {
  const parsed = addExpenseSchema.safeParse(data)
  if (!parsed.success) {
    const errors = parsed.error.flatten().fieldErrors
    const message = Object.values(errors).flat().join('; ')
    throw new Error(message || 'Invalid expense data')
  }

  const userId = await getUserId()

  const id = crypto.randomUUID()
  // Sprint 05: limit asserts + insert in one transaction serialized by a
  // user-row lock — parallel calls can no longer both pass the limit check.
  await db.transaction(async (tx) => {
    await lockUserRow(tx, userId)
    await assertTransactionLimit(userId, 1, tx)
    await assertNewAccountAllowed(userId, parsed.data.paymentMethod, tx)
    await tx.insert(expense).values({
      id,
      userId,
      amount: parsed.data.amount.toString(),
      category: parsed.data.category,
      description: parsed.data.description,
      date: parsed.data.date,
      paymentMethod: parsed.data.paymentMethod || 'cash',
      receipt: parsed.data.receipt,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
  })

  revalidatePath('/expenses')
  revalidatePath('/dashboard')
  return { id }
}

export async function updateExpense(
  id: string,
  data: {
    amount?: number
    category?: string
    description?: string
    date?: string
    paymentMethod?: string
    receipt?: string
  }
) {
  const parsed = updateExpenseSchema.safeParse(data)
  if (!parsed.success) {
    const errors = parsed.error.flatten().fieldErrors
    const message = Object.values(errors).flat().join('; ')
    throw new Error(message || 'Invalid expense data')
  }

  const userId = await getUserId()

  const [existing] = await db
    .select({ description: expense.description, category: expense.category })
    .from(expense)
    .where(and(eq(expense.id, id), eq(expense.userId, userId)))

  // Changing paymentMethod to a new account must respect the same limit as
  // addExpense, or the account cap is bypassable via edits. Assert + update
  // serialized in one transaction (Sprint 05).
  await db.transaction(async (tx) => {
    if (parsed.data.paymentMethod) {
      await lockUserRow(tx, userId)
      await assertNewAccountAllowed(userId, parsed.data.paymentMethod, tx)
    }
    await tx
      .update(expense)
      .set({
        ...parsed.data,
        amount: parsed.data.amount?.toString(),
        updatedAt: new Date(),
      })
      .where(and(eq(expense.id, id), eq(expense.userId, userId)))
  })

  const nextCategory = parsed.data.category
  const description = parsed.data.description ?? existing?.description
  if (existing && nextCategory && nextCategory !== existing.category && description) {
    await upsertCategoryRule(userId, description, nextCategory)
  }

  revalidatePath('/expenses')
  revalidatePath('/dashboard')
}

export async function deleteExpense(id: string) {
  const userId = await getUserId()

  // Soft delete (Sprint 04 tombstone): stale offline upserts must not resurrect it.
  const now = new Date()
  await db
    .update(expense)
    .set({ deletedAt: now, updatedAt: now })
    .where(and(eq(expense.id, id), eq(expense.userId, userId), isNull(expense.deletedAt)))

  revalidatePath('/expenses')
  revalidatePath('/dashboard')
}

export async function getExpensesByCategory(month?: string) {
  const userId = await getUserId()
  const targetMonth = month ?? getCurrentMonth()

  const startDate = `${targetMonth}-01`
  const endDate = formatLocalDate(endOfMonth(parseISO(startDate)))

  const expenses = await db
    .select()
    .from(expense)
    .where(
      and(
        eq(expense.userId, userId),
        isNull(expense.deletedAt),
        gte(expense.date, startDate),
        lte(expense.date, endDate)
      )
    )

  const grouped: Record<string, number> = {}
  for (const exp of expenses) {
    grouped[exp.category] = (grouped[exp.category] || 0) + parseFloat(exp.amount)
  }

  return grouped
}

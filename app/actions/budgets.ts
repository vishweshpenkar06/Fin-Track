'use server'

import { z } from 'zod'
import { db } from '@/lib/db'
import { budget, expense } from '@/lib/db/schema'
import { and, eq, desc, gte, lte, sql, isNull } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { endOfMonth, parseISO } from 'date-fns'
import { CATEGORIES } from '@/lib/categories'
import { getUserId } from '@/lib/auth-utils'
import { formatLocalDate } from '@/lib/date-utils'
import { isoMonth } from '@/lib/validation'

const BUDGET_CATEGORIES = CATEGORIES.filter(c => c !== 'Income') as unknown as [string, ...string[]]

const addBudgetSchema = z.object({
  category: z.enum(BUDGET_CATEGORIES, { message: 'Invalid category' }),
  limit: z.number().positive('Budget limit must be a positive number'),
  month: isoMonth,
  alerts: z.boolean().optional(),
})

const updateBudgetSchema = z.object({
  limit: z.number().positive('Budget limit must be a positive number').optional(),
  alerts: z.boolean().optional(),
})

export async function getBudgets(month?: string) {
  const userId = await getUserId()

  const budgetConditions = [eq(budget.userId, userId), isNull(budget.deletedAt)]
  if (month) {
    budgetConditions.push(eq(budget.month, month))
  }

  const budgets = await db
    .select()
    .from(budget)
    .where(and(...budgetConditions))
    .orderBy(desc(budget.createdAt))

  if (budgets.length === 0) return []

  // Single grouped query instead of N+1, grouped per (month, category):
  // previously spent was computed only for budgets[0].month and wrongly
  // applied to budgets of every other month.
  const months = [...new Set(budgets.map((b) => b.month))].sort()
  const rangeStart = `${months[0]}-01`
  const rangeEnd = formatLocalDate(endOfMonth(parseISO(`${months[months.length - 1]}-01`)))

  const spentResults = await db
    .select({
      month: sql<string>`substr(${expense.date}::text, 1, 7)`,
      category: expense.category,
      spent: sql<string>`sum(${expense.amount}::numeric)`,
    })
    .from(expense)
    .where(
      and(
        eq(expense.userId, userId),
        isNull(expense.deletedAt),
        gte(expense.date, rangeStart),
        lte(expense.date, rangeEnd)
      )
    )
    .groupBy(sql`substr(${expense.date}::text, 1, 7)`, expense.category)

  const spentByMonthCategory: Record<string, string> = {}
  for (const row of spentResults) {
    spentByMonthCategory[`${row.month}|${row.category}`] = row.spent
  }

  return budgets.map((b) => ({
    ...b,
    spent: spentByMonthCategory[`${b.month}|${b.category}`] ?? '0',
  }))
}

export async function addBudget(data: {
  category: string
  limit: number
  month: string
  alerts?: boolean
}) {
  const parsed = addBudgetSchema.safeParse(data)
  if (!parsed.success) {
    const errors = parsed.error.flatten().fieldErrors
    const message = Object.values(errors).flat().join('; ')
    throw new Error(message || 'Invalid budget data')
  }

  const userId = await getUserId()

  // Upsert on (userId, category, month): re-adding a budget updates its limit
  // instead of creating a duplicate that double-counts the overview.
  const [row] = await db
    .insert(budget)
    .values({
      id: crypto.randomUUID(),
      userId,
      category: parsed.data.category,
      limit: parsed.data.limit.toString(),
      spent: '0',
      month: parsed.data.month,
      alerts: parsed.data.alerts ?? true,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [budget.userId, budget.category, budget.month],
      set: {
        limit: parsed.data.limit.toString(),
        alerts: parsed.data.alerts ?? true,
        updatedAt: new Date(),
      },
    })
    .returning({ id: budget.id })
  const id = row.id

  revalidatePath('/budgets')
  revalidatePath('/dashboard')
  return { id }
}

export async function updateBudget(
  id: string,
  data: {
    limit?: number
    alerts?: boolean
  }
) {
  const parsed = updateBudgetSchema.safeParse(data)
  if (!parsed.success) {
    const errors = parsed.error.flatten().fieldErrors
    const message = Object.values(errors).flat().join('; ')
    throw new Error(message || 'Invalid budget data')
  }

  const userId = await getUserId()

  await db
    .update(budget)
    .set({
      ...parsed.data,
      limit: parsed.data.limit?.toString(),
      updatedAt: new Date(),
    })
    .where(and(eq(budget.id, id), eq(budget.userId, userId)))

  revalidatePath('/budgets')
  revalidatePath('/dashboard')
}

export async function deleteBudget(id: string) {
  const userId = await getUserId()

  const now = new Date()
  await db
    .update(budget)
    .set({ deletedAt: now, updatedAt: now })
    .where(and(eq(budget.id, id), eq(budget.userId, userId), isNull(budget.deletedAt)))

  revalidatePath('/budgets')
  revalidatePath('/dashboard')
}

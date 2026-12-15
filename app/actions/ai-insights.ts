'use server'

import { db } from '@/lib/db'
import { budget, expense, income, user } from '@/lib/db/schema'
import { and, eq, gte, isNull } from 'drizzle-orm'
import { subMonths } from 'date-fns'
import { getUserId } from '@/lib/auth-utils'
import { formatLocalDate } from '@/lib/date-utils'
import { suggestCategory, getSuggestionConfidence } from '@/lib/ai/categorizer'
import { getUserCategoryRules } from '@/lib/ai/user-rules'
import { getActiveRecurringSeries } from '@/lib/ai/recurring-store'
import { buildInsights } from '@/lib/ai/insight-rules'
import { geminiNarrative } from '@/lib/ai/gemini'
import type { AIInsight } from '@/lib/ai/insight-types'

export type { AIInsight }

export async function getAIInsights(): Promise<AIInsight[]> {
  const userId = await getUserId()
  const sixMonthsAgo = formatLocalDate(subMonths(new Date(), 6))

  const [expenses, incomes, budgets, recurring] = await Promise.all([
    db
      .select({
        id: expense.id,
        date: expense.date,
        amount: expense.amount,
        description: expense.description,
        category: expense.category,
      })
      .from(expense)
      .where(and(eq(expense.userId, userId), isNull(expense.deletedAt), gte(expense.date, sixMonthsAgo))),
    db
      .select({ date: income.date, amount: income.amount })
      .from(income)
      .where(and(eq(income.userId, userId), gte(income.date, sixMonthsAgo))),
    db.select().from(budget).where(and(eq(budget.userId, userId), isNull(budget.deletedAt))),
    getActiveRecurringSeries(userId),
  ])

  const [me] = await db.select({ currency: user.currency }).from(user).where(eq(user.id, userId)).limit(1)

  const insights = buildInsights({
    currency: me?.currency ?? 'INR',
    expenses: expenses.map((row) => ({
      id: row.id,
      date: row.date,
      amount: parseFloat(row.amount),
      description: row.description ?? row.category,
      category: row.category,
    })),
    incomes: incomes.map((row) => ({ date: row.date, amount: parseFloat(row.amount) })),
    budgets: budgets.map((row) => ({
      category: row.category,
      limit: parseFloat(row.limit),
      month: row.month,
    })),
    recurring: recurring.map((row) => ({
      merchantPattern: row.merchantPattern,
      category: row.category,
      averageAmount: row.averageAmount,
      monthlyAmount: row.monthlyAmount,
      frequency: row.frequency,
    })),
  })

  const narrative = insights.find((insight) => insight.type === 'narrative')
  if (narrative) {
    const allowedNumbers = (narrative.description.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((token) =>
      Number(token.replace(/,/g, ''))
    )
    const generated = await geminiNarrative({
      summary: narrative.description,
      facts: narrative.evidence.map((item) => `${item.label}: ${item.value}`),
      allowedNumbers,
    })

    if (generated) narrative.description = `${narrative.description} ${generated}`
  }

  return insights
}

export async function suggestCategoryForDescription(description: string): Promise<{
  category: string | null
  confidence: number
} | null> {
  if (!description || description.length < 3) return null

  const userId = await getUserId()
  const rules = await getUserCategoryRules(userId)
  const category = suggestCategory(description, rules)
  if (!category) return null

  return {
    category,
    confidence: getSuggestionConfidence(description, rules),
  }
}

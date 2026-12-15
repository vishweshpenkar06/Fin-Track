'use server'

import { inArray } from 'drizzle-orm'
import { eq } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { db } from '@/lib/db'
import { and } from 'drizzle-orm'
import { budget, expense, goal, householdMember, income } from '@/lib/db/schema'
import { getUserId } from '@/lib/auth-utils'
import { getUsageSummary } from '@/lib/billing/usage'
import { limitsFor } from '@/lib/billing/limits'
import { backupDataSchema, type BackupData } from '@/lib/backup/schema'

const CHUNK = 250

// Legacy rows may hold float artifacts ("0.30000000000000004") that fail the
// backup amount schema and made the whole export throw. Normalize on export.
function money(value: string): string {
  const parsed = parseFloat(value)
  return Number.isFinite(parsed) ? String(Math.round(parsed * 100) / 100) : value
}

async function assertBackupAllowed(userId: string): Promise<void> {
  const { plan } = await getUsageSummary(userId)
  if (!limitsFor(plan).encryptedBackup) {
    throw new Error('Encrypted backups are a Pro feature. Upgrade to export or restore.')
  }
}

export async function getBackupData(): Promise<BackupData> {
  const userId = await getUserId()
  await assertBackupAllowed(userId)

  const [expenses, budgets, incomes, goals] = await Promise.all([
    db.select().from(expense).where(eq(expense.userId, userId)),
    db.select().from(budget).where(eq(budget.userId, userId)),
    db.select().from(income).where(eq(income.userId, userId)),
    db.select().from(goal).where(eq(goal.userId, userId)),
  ])

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    expenses: expenses.map((row) => ({
      id: row.id,
      amount: money(row.amount),
      category: row.category,
      description: row.description,
      date: row.date,
      paymentMethod: row.paymentMethod,
      importHash: row.importHash,
      householdId: row.householdId,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    })),
    budgets: budgets.map((row) => ({
      id: row.id,
      category: row.category,
      limit: money(row.limit),
      month: row.month,
      alerts: row.alerts,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    })),
    income: incomes.map((row) => ({
      id: row.id,
      amount: money(row.amount),
      importHash: row.importHash,
      source: row.source,
      date: row.date,
      description: row.description,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    })),
    goals: goals.map((row) => ({
      id: row.id,
      name: row.name,
      targetAmount: money(row.targetAmount),
      currentAmount: row.currentAmount === null ? null : money(row.currentAmount),
      deadline: row.deadline,
      category: row.category,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    })),
  }
}

function parseDate(value: string | undefined): Date {
  if (!value) return new Date()
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? new Date() : date
}

export async function restoreBackup(raw: unknown) {
  const userId = await getUserId()
  await assertBackupAllowed(userId)

  // Reject oversize payloads before validation work (Sprint 02 Task 2.4).
  if (JSON.stringify(raw).length > 15 * 1024 * 1024) {
    throw new Error('Backup file is too large to restore.')
  }

  const parsed = backupDataSchema.safeParse(raw)
  if (!parsed.success) throw new Error('Backup file is invalid or corrupted.')
  const data = parsed.data

  const total = data.expenses.length + data.budgets.length + data.income.length + data.goals.length
  if (total > 10_000) throw new Error('Backup is too large to restore in one go.')

  const result = { expenses: 0, budgets: 0, income: 0, goals: 0 }

  const expenseIds = data.expenses.map((row) => row.id)
  const budgetIds = data.budgets.map((row) => row.id)
  const incomeIds = data.income.map((row) => row.id)
  const goalIds = data.goals.map((row) => row.id)

  const [existingExpenses, existingBudgets, existingIncome, existingGoals] = await Promise.all([
    expenseIds.length ? db.select({ id: expense.id, userId: expense.userId }).from(expense).where(inArray(expense.id, expenseIds)) : [],
    budgetIds.length ? db.select({ id: budget.id, userId: budget.userId }).from(budget).where(inArray(budget.id, budgetIds)) : [],
    incomeIds.length ? db.select({ id: income.id, userId: income.userId }).from(income).where(inArray(income.id, incomeIds)) : [],
    goalIds.length ? db.select({ id: goal.id, userId: goal.userId }).from(goal).where(inArray(goal.id, goalIds)) : [],
  ])

  const maps = {
    expense: new Map(existingExpenses.map((row) => [row.id, row.userId])),
    budget: new Map(existingBudgets.map((row) => [row.id, row.userId])),
    income: new Map(existingIncome.map((row) => [row.id, row.userId])),
    goal: new Map(existingGoals.map((row) => [row.id, row.userId])),
  }

  const resolveId = (
    id: string,
    map: Map<string, string>
  ): { id: string; owned: boolean } => {
    const owner = map.get(id)
    if (!owner) return { id, owned: false }
    if (owner === userId) return { id, owned: true }
    return { id: crypto.randomUUID(), owned: false }
  }

  // Only re-link household assignments the restoring user still belongs to.
  const householdIds = [
    ...new Set(
      data.expenses.map((row) => row.householdId).filter((id): id is string => Boolean(id))
    ),
  ]
  const memberships = householdIds.length
    ? await db
        .select({ householdId: householdMember.householdId })
        .from(householdMember)
        .where(
          and(
            eq(householdMember.userId, userId),
            inArray(householdMember.householdId, householdIds)
          )
        )
    : []
  const memberHouseholdIds = new Set(memberships.map((row) => row.householdId))

  const expenseInserts: Array<typeof expense.$inferInsert> = []
  const budgetInserts: Array<typeof budget.$inferInsert> = []
  const incomeInserts: Array<typeof income.$inferInsert> = []
  const goalInserts: Array<typeof goal.$inferInsert> = []

  for (const row of data.expenses) {
    const resolved = resolveId(row.id, maps.expense)
    const values = {
      amount: row.amount,
      category: row.category,
      description: row.description ?? null,
      date: row.date,
      paymentMethod: row.paymentMethod ?? 'cash',
      importHash: row.importHash ?? null,
      householdId:
        row.householdId && memberHouseholdIds.has(row.householdId) ? row.householdId : null,
      createdAt: parseDate(row.createdAt),
      updatedAt: parseDate(row.updatedAt),
    }

    if (resolved.owned) {
      await db.update(expense).set(values).where(eq(expense.id, resolved.id))
    } else {
      expenseInserts.push({ id: resolved.id, userId, ...values })
    }
    result.expenses++
  }

  for (const row of data.budgets) {
    const resolved = resolveId(row.id, maps.budget)
    const values = {
      category: row.category,
      limit: row.limit,
      month: row.month,
      alerts: row.alerts ?? true,
      createdAt: parseDate(row.createdAt),
      updatedAt: parseDate(row.updatedAt),
    }

    if (resolved.owned) {
      await db.update(budget).set(values).where(eq(budget.id, resolved.id))
    } else {
      budgetInserts.push({ id: resolved.id, userId, spent: '0', ...values })
    }
    result.budgets++
  }

  for (const row of data.income) {
    const resolved = resolveId(row.id, maps.income)
    const values = {
      amount: row.amount,
      importHash: row.importHash ?? null,
      source: row.source,
      date: row.date,
      description: row.description ?? null,
      createdAt: parseDate(row.createdAt),
      updatedAt: parseDate(row.updatedAt),
    }

    if (resolved.owned) {
      await db.update(income).set(values).where(eq(income.id, resolved.id))
    } else {
      incomeInserts.push({ id: resolved.id, userId, ...values })
    }
    result.income++
  }

  for (const row of data.goals) {
    const resolved = resolveId(row.id, maps.goal)
    const values = {
      name: row.name,
      targetAmount: row.targetAmount,
      currentAmount: row.currentAmount ?? '0',
      deadline: row.deadline ?? null,
      category: row.category ?? null,
      createdAt: parseDate(row.createdAt),
      updatedAt: parseDate(row.updatedAt),
    }

    if (resolved.owned) {
      await db.update(goal).set(values).where(eq(goal.id, resolved.id))
    } else {
      goalInserts.push({ id: resolved.id, userId, ...values })
    }
    result.goals++
  }

  const batches: Array<Promise<unknown>> = []
  for (let index = 0; index < expenseInserts.length; index += CHUNK) {
    batches.push(db.insert(expense).values(expenseInserts.slice(index, index + CHUNK)))
  }
  for (let index = 0; index < budgetInserts.length; index += CHUNK) {
    batches.push(db.insert(budget).values(budgetInserts.slice(index, index + CHUNK)))
  }
  for (let index = 0; index < incomeInserts.length; index += CHUNK) {
    batches.push(db.insert(income).values(incomeInserts.slice(index, index + CHUNK)))
  }
  for (let index = 0; index < goalInserts.length; index += CHUNK) {
    batches.push(db.insert(goal).values(goalInserts.slice(index, index + CHUNK)))
  }

  await Promise.all(batches)

  revalidatePath('/dashboard')
  revalidatePath('/expenses')
  revalidatePath('/budgets')
  revalidatePath('/income')
  revalidatePath('/goals')

  return { restored: total, ...result }
}

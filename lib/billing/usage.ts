import { db } from '@/lib/db'
import { expense, householdMember, income, user } from '@/lib/db/schema'
import { and, eq, gte, sql, isNull } from 'drizzle-orm'
import { startOfMonth } from 'date-fns'
import {
  checkAccountLimit,
  checkImport,
  checkTransactionLimit,
  limitsFor,
  normalizePlan,
  usagePercent,
  type Plan,
} from './limits'

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
/** Query executor: the db handle, or a transaction (Sprint 05 serialized limits). */
export type Executor = typeof db | Tx

/** Lock the user row inside a transaction so limit check + insert serialize per user. */
export async function lockUserRow(tx: Tx, userId: string): Promise<void> {
  await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for('update')
}

export async function getUserPlan(userId: string, ex: Executor = db): Promise<Plan> {
  const [row] = await ex.select({ plan: user.plan }).from(user).where(eq(user.id, userId))
  return normalizePlan(row?.plan)
}

export async function getMonthlyTransactionCount(userId: string, ex: Executor = db): Promise<number> {
  const monthStart = startOfMonth(new Date())
  // The limit is advertised as "transactions/month" and the dashboard merges
  // income + expenses, so count both — expenses-only made income unlimited.
  const [[expenseRow], [incomeRow]] = await Promise.all([
    ex
      .select({ total: sql<number>`count(*)::int` })
      .from(expense)
      .where(and(eq(expense.userId, userId), isNull(expense.deletedAt), gte(expense.createdAt, monthStart))),
    ex
      .select({ total: sql<number>`count(*)::int` })
      .from(income)
      .where(and(eq(income.userId, userId), gte(income.createdAt, monthStart))),
  ])

  return (expenseRow?.total ?? 0) + (incomeRow?.total ?? 0)
}

export async function getUsedAccounts(userId: string, ex: Executor = db): Promise<string[]> {
  const rows = await ex
    .selectDistinct({ method: expense.paymentMethod })
    .from(expense)
    .where(and(eq(expense.userId, userId), isNull(expense.deletedAt)))

  return rows
    .map((row) => row.method)
    .filter((method): method is string => Boolean(method && method !== 'cash'))
}

export async function getUsageSummary(userId: string) {
  const [plan, transactions, accounts, households] = await Promise.all([
    getUserPlan(userId),
    getMonthlyTransactionCount(userId),
    getUsedAccounts(userId),
    getHouseholdCount(userId),
  ])

  const limits = limitsFor(plan)
  const transactionCheck = checkTransactionLimit(plan, transactions, 0)
  const accountCheck = checkAccountLimit(plan, accounts)

  return {
    plan,
    limits,
    transactions: {
      used: transactions,
      limit: limits.transactionsPerMonth,
      percent: usagePercent(transactions, limits.transactionsPerMonth),
      remaining: transactionCheck.remaining,
    },
    accounts: {
      used: accounts.length,
      limit: limits.accounts,
      percent: usagePercent(accounts.length, limits.accounts),
      remaining: accountCheck.remaining,
    },
    households: {
      used: households,
      limit: limits.households,
      percent: usagePercent(households, limits.households),
      remaining: Math.max(0, limits.households - households),
    },
    import: checkImport(plan),
  }
}

async function getHouseholdCount(userId: string): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(householdMember)
    .where(eq(householdMember.userId, userId))
  return row?.total ?? 0
}

export async function assertImportAllowed(userId: string): Promise<void> {
  const plan = await getUserPlan(userId)
  const check = checkImport(plan)
  if (!check.allowed) throw new Error(check.reason)
}

export async function assertTransactionLimit(
  userId: string,
  adding = 1,
  ex: Executor = db
): Promise<void> {
  const [plan, used] = await Promise.all([getUserPlan(userId, ex), getMonthlyTransactionCount(userId, ex)])
  const check = checkTransactionLimit(plan, used, adding)
  if (!check.allowed) throw new Error(check.reason)
}

export async function assertNewAccountAllowed(
  userId: string,
  paymentMethod: string | undefined,
  ex: Executor = db
): Promise<void> {
  if (!paymentMethod || paymentMethod.trim().toLowerCase() === 'cash') return

  const [plan, accounts] = await Promise.all([getUserPlan(userId, ex), getUsedAccounts(userId, ex)])
  const normalized = paymentMethod.trim().toLowerCase()
  const existing = new Set(accounts.map((account) => account.toLowerCase()))
  if (existing.has(normalized)) return

  const check = checkAccountLimit(plan, accounts.length + 1)
  if (!check.allowed) throw new Error(check.reason)
}

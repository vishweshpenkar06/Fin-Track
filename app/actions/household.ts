'use server'

import { z } from 'zod'
import { and, desc, eq, gte, lte, sql, isNull } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { endOfMonth, parseISO } from 'date-fns'
import { db } from '@/lib/db'
import { expense, household, householdBudget, householdMember, user } from '@/lib/db/schema'
import { getUserId } from '@/lib/auth-utils'
import { formatLocalDate, getCurrentMonth } from '@/lib/date-utils'
import { EXPENSE_CATEGORIES } from '@/lib/categories'
import { checkHouseholdLimit } from '@/lib/billing/limits'
import { getUsageSummary } from '@/lib/billing/usage'
import { computeSettlement, type SettlementSummary } from '@/lib/household/settle'
import { isoMonth } from '@/lib/validation'

const categorySchema = z.enum(EXPENSE_CATEGORIES as [string, ...string[]])
const monthSchema = isoMonth

async function getMembership(userId: string, householdId: string) {
  const [membership] = await db
    .select()
    .from(householdMember)
    .where(
      and(eq(householdMember.userId, userId), eq(householdMember.householdId, householdId))
    )
  return membership ?? null
}

async function assertHouseholdMember(userId: string, householdId: string) {
  const membership = await getMembership(userId, householdId)
  if (!membership) throw new Error('You are not a member of this household.')
  return membership
}

export async function getHouseholds() {
  const userId = await getUserId()

  return db
    .select({
      id: household.id,
      name: household.name,
      ownerId: household.ownerId,
      inviteCode: household.inviteCode,
      role: householdMember.role,
      shareWeight: householdMember.shareWeight,
    })
    .from(householdMember)
    .innerJoin(household, eq(household.id, householdMember.householdId))
    .where(eq(householdMember.userId, userId))
    .orderBy(household.createdAt)
}

export async function createHousehold(name: string) {
  const userId = await getUserId()
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Household name is required.')

  const usage = await getUsageSummary(userId)
  const check = checkHouseholdLimit(usage.plan, usage.households.used)
  if (!check.allowed) throw new Error(check.reason)

  const id = crypto.randomUUID()
  const inviteCode = crypto.randomUUID().replace(/-/g, '').slice(0, 10)
  const now = new Date()

  await db.transaction(async (tx) => {
    await tx.insert(household).values({
      id,
      name: trimmed.slice(0, 80),
      ownerId: userId,
      inviteCode,
      createdAt: now,
      updatedAt: now,
    })
    await tx.insert(householdMember).values({
      id: crypto.randomUUID(),
      householdId: id,
      userId,
      role: 'owner',
      shareWeight: '1',
      createdAt: now,
    })
  })

  revalidatePath('/household')
  return { id, inviteCode }
}

export async function joinHousehold(inviteCode: string) {
  const userId = await getUserId()
  const code = inviteCode.trim()
  if (!code) throw new Error('Invite code is required.')

  const [target] = await db
    .select({ id: household.id })
    .from(household)
    .where(eq(household.inviteCode, code))

  if (!target) throw new Error('Invalid invite link.')

  const existing = await getMembership(userId, target.id)
  if (existing) return { id: target.id }

  const usage = await getUsageSummary(userId)
  const check = checkHouseholdLimit(usage.plan, usage.households.used)
  if (!check.allowed) throw new Error(check.reason)

  await db.insert(householdMember).values({
    id: crypto.randomUUID(),
    householdId: target.id,
    userId,
    role: 'member',
    shareWeight: '1',
    createdAt: new Date(),
  })

  revalidatePath('/household')
  return { id: target.id }
}

export interface HouseholdDetails {
  household: { id: string; name: string; ownerId: string; inviteCode: string }
  members: Array<{
    userId: string
    name: string
    email: string
    role: string
    shareWeight: number
  }>
  budgets: Array<{
    id: string
    category: string
    limit: number
    spent: number
  }>
  expenses: Array<{
    id: string
    userId: string
    userName: string
    description: string
    category: string
    amount: number
    date: string
  }>
  settlement: SettlementSummary
  month: string
}

export async function getHouseholdDetails(
  householdId: string,
  month: string = getCurrentMonth()
): Promise<HouseholdDetails> {
  const userId = await getUserId()
  await assertHouseholdMember(userId, householdId)

  const [householdRow] = await db
    .select()
    .from(household)
    .where(eq(household.id, householdId))
  if (!householdRow) throw new Error('Household not found.')

  const memberRows = await db
    .select({
      userId: householdMember.userId,
      role: householdMember.role,
      shareWeight: householdMember.shareWeight,
      name: user.name,
      email: user.email,
    })
    .from(householdMember)
    .innerJoin(user, eq(user.id, householdMember.userId))
    .where(eq(householdMember.householdId, householdId))
    .orderBy(householdMember.createdAt)

  const monthStart = `${month}-01`
  const monthEnd = formatLocalDate(endOfMonth(parseISO(monthStart)))

  const [budgetRows, spentRows, expenseRows] = await Promise.all([
    db
      .select()
      .from(householdBudget)
      .where(and(eq(householdBudget.householdId, householdId), eq(householdBudget.month, month)))
      .orderBy(desc(householdBudget.createdAt)),
    db
      .select({
        category: expense.category,
        spent: sql<string>`sum(${expense.amount}::numeric)`,
      })
      .from(expense)
      .where(
        and(
          eq(expense.householdId, householdId),
          isNull(expense.deletedAt),
          gte(expense.date, monthStart),
          lte(expense.date, monthEnd)
        )
      )
      .groupBy(expense.category),
    db
      .select({
        id: expense.id,
        userId: expense.userId,
        description: expense.description,
        category: expense.category,
        amount: expense.amount,
        date: expense.date,
      })
      .from(expense)
      .where(
        and(
          eq(expense.householdId, householdId),
          isNull(expense.deletedAt),
          gte(expense.date, monthStart),
          lte(expense.date, monthEnd)
        )
      )
      .orderBy(desc(expense.date))
      .limit(100),
  ])

  const spentByCategory = new Map(spentRows.map((row) => [row.category, parseFloat(row.spent)]))
  const nameById = new Map(memberRows.map((member) => [member.userId, member.name]))

  const budgets = budgetRows.map((row) => ({
    id: row.id,
    category: row.category,
    limit: parseFloat(row.limit),
    spent: spentByCategory.get(row.category) ?? 0,
  }))

  const expenses = expenseRows.map((row) => ({
    id: row.id,
    userId: row.userId,
    userName: nameById.get(row.userId) ?? 'Unknown',
    description: row.description ?? row.category,
    category: row.category,
    amount: parseFloat(row.amount),
    date: row.date,
  }))

  const members = memberRows.map((member) => ({
    userId: member.userId,
    name: member.name,
    email: member.email,
    role: member.role,
    shareWeight: parseFloat(member.shareWeight),
  }))

  const settlement = computeSettlement(
    members.map((member) => ({
      userId: member.userId,
      name: member.name,
      weight: member.shareWeight,
    })),
    expenses.map((row) => ({ userId: row.userId, amount: row.amount }))
  )

  return {
    household: {
      id: householdRow.id,
      name: householdRow.name,
      ownerId: householdRow.ownerId,
      inviteCode: householdRow.inviteCode,
    },
    members,
    budgets,
    expenses,
    settlement,
    month,
  }
}

export async function addHouseholdBudget(input: {
  householdId: string
  category: string
  limit: number
  month: string
}) {
  const parsed = z
    .object({
      householdId: z.string().min(1),
      category: categorySchema,
      limit: z.number().positive(),
      month: monthSchema,
    })
    .safeParse(input)
  if (!parsed.success) throw new Error('Invalid household budget.')

  const userId = await getUserId()
  await assertHouseholdMember(userId, parsed.data.householdId)

  const now = new Date()
  await db
    .insert(householdBudget)
    .values({
      id: crypto.randomUUID(),
      householdId: parsed.data.householdId,
      category: parsed.data.category,
      limit: parsed.data.limit.toString(),
      month: parsed.data.month,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [householdBudget.householdId, householdBudget.category, householdBudget.month],
      set: { limit: parsed.data.limit.toString(), updatedAt: now },
    })

  revalidatePath('/household')
  revalidatePath('/budgets')
}

export async function deleteHouseholdBudget(id: string) {
  const userId = await getUserId()

  const [row] = await db
    .select({ householdId: householdBudget.householdId })
    .from(householdBudget)
    .where(eq(householdBudget.id, id))
  if (!row) return

  await assertHouseholdMember(userId, row.householdId)
  await db.delete(householdBudget).where(eq(householdBudget.id, id))

  revalidatePath('/household')
}

export async function setExpenseHousehold(expenseId: string, householdId: string | null) {
  const userId = await getUserId()

  if (householdId) await assertHouseholdMember(userId, householdId)

  await db
    .update(expense)
    .set({ householdId, updatedAt: new Date() })
    .where(and(eq(expense.id, expenseId), eq(expense.userId, userId)))

  revalidatePath('/household')
  revalidatePath('/expenses')
}

export async function updateMemberWeight(input: {
  householdId: string
  userId: string
  weight: number
}) {
  const parsed = z
    .object({
      householdId: z.string().min(1),
      userId: z.string().min(1),
      // > 0: a zero weight makes the member owe nothing in settlements.
      weight: z.number().positive().max(10),
    })
    .safeParse(input)
  if (!parsed.success) throw new Error('Weight must be between 0 and 10 (exclusive).')

  const requesterId = await getUserId()
  // Only the household owner may rewrite weights — otherwise any member can
  // set their own weight to ~0 (or inflate a victim's) and falsify settlements.
  const [hh] = await db
    .select({ ownerId: household.ownerId })
    .from(household)
    .where(eq(household.id, parsed.data.householdId))
  if (!hh || hh.ownerId !== requesterId) {
    throw new Error('Only the household owner can change member weights.')
  }

  await db
    .update(householdMember)
    .set({ shareWeight: parsed.data.weight.toString() })
    .where(
      and(
        eq(householdMember.householdId, parsed.data.householdId),
        eq(householdMember.userId, parsed.data.userId)
      )
    )

  revalidatePath('/household')
}

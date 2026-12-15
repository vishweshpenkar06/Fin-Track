'use server'

import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import {
  expense,
  budget,
  income,
  user,
  goal,
  categoryRule,
  recurringSeries,
  household,
  householdMember,
} from '@/lib/db/schema'
import { and, eq, inArray } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { getUserId } from '@/lib/auth-utils'

export async function getCurrentUser() {
  const userId = await getUserId()
  const [row] = await db.select().from(user).where(eq(user.id, userId)).limit(1)
  return row
}

export async function updateUserCurrency(currency: string) {
  const userId = await getUserId()
  await db
    .update(user)
    .set({ currency, onboardingCompleted: true, updatedAt: new Date() })
    .where(eq(user.id, userId))
  revalidatePath('/dashboard')
  revalidatePath('/reports')
  revalidatePath('/settings')
}

export async function updateUserName(name: string) {
  if (!name.trim()) throw new Error('Name is required')
  const { headers } = await import('next/headers')
  await auth.api.updateUser({ body: { name: name.trim() }, headers: await headers() })
  revalidatePath('/dashboard')
  revalidatePath('/settings')
}

export async function updateNotificationPreferences(prefs: {
  budgetAlerts?: boolean
  weeklySummary?: boolean
  aiInsights?: boolean
}) {
  const userId = await getUserId()
  const [current] = await db.select({ notificationPreferences: user.notificationPreferences }).from(user).where(eq(user.id, userId)).limit(1)
  const merged = { ...(current?.notificationPreferences as Record<string, boolean> ?? {}), ...prefs }
  await db.update(user).set({ notificationPreferences: merged, updatedAt: new Date() }).where(eq(user.id, userId))
  revalidatePath('/settings')
}

export async function deleteAllUserData() {
  const userId = await getUserId()

  try {
    // Sprint 04 Task 4.6: one transaction — a mid-sequence failure must not
    // leave a half-deleted account. Only the CALLER's own expenses get their
    // householdId nulled; other members' rows are untouched (deleting the
    // owned household itself SET NULLs them via the Sprint 01 FK).
    await db.transaction(async (tx) => {
      const ownedHouseholds = await tx
        .select({ id: household.id })
        .from(household)
        .where(eq(household.ownerId, userId))
      const ownedHouseholdIds = ownedHouseholds.map((row) => row.id)

      if (ownedHouseholdIds.length > 0) {
        await tx
          .update(expense)
          .set({ householdId: null })
          .where(
            and(eq(expense.userId, userId), inArray(expense.householdId, ownedHouseholdIds))
          )
      }

      await tx.delete(householdMember).where(eq(householdMember.userId, userId))
      if (ownedHouseholdIds.length > 0) {
        await tx.delete(household).where(inArray(household.id, ownedHouseholdIds))
      }

      await tx.delete(expense).where(eq(expense.userId, userId))
      await tx.delete(budget).where(eq(budget.userId, userId))
      await tx.delete(income).where(eq(income.userId, userId))
      await tx.delete(goal).where(eq(goal.userId, userId))
      await tx.delete(categoryRule).where(eq(categoryRule.userId, userId))
      await tx.delete(recurringSeries).where(eq(recurringSeries.userId, userId))
    })

    revalidatePath('/dashboard')
    revalidatePath('/expenses')
    revalidatePath('/budgets')
    revalidatePath('/reports')
    revalidatePath('/goals')
    revalidatePath('/household')
    revalidatePath('/recurring')
    return { success: true }
  } catch (error) {
    console.error('Failed to delete user data:', error)
    throw error
  }
}

export async function getFullExportData() {
  const userId = await getUserId()
  const [currentUser, userExpenses, userBudgets, userIncome, userGoals, rules] =
    await Promise.all([
      db.select().from(user).where(eq(user.id, userId)).limit(1),
      db.select().from(expense).where(eq(expense.userId, userId)),
      db.select().from(budget).where(eq(budget.userId, userId)),
      db.select().from(income).where(eq(income.userId, userId)),
      db.select().from(goal).where(eq(goal.userId, userId)),
      db.select().from(categoryRule).where(eq(categoryRule.userId, userId)),
    ])
  const memberships = await db
    .select({ householdId: householdMember.householdId, role: householdMember.role, shareWeight: householdMember.shareWeight })
    .from(householdMember)
    .where(eq(householdMember.userId, userId))
  return {
    user: currentUser[0] ?? null,
    expenses: userExpenses,
    budgets: userBudgets,
    incomes: userIncome,
    goals: userGoals,
    categoryRules: rules,
    householdMemberships: memberships,
    exportDate: new Date().toISOString(),
  }
}

export async function signOut() {
  try {
    const { headers } = await import('next/headers')
    await auth.api.signOut({ headers: await headers() })
    revalidatePath('/')
    return { success: true }
  } catch (error) {
    console.error('Failed to sign out:', error)
    throw error
  }
}

import { db } from '@/lib/db'
import { categoryRule } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'
import { deriveRulePattern } from './normalize-merchant'
import type { CategoryRule } from './rules'

export async function getUserCategoryRules(userId: string): Promise<CategoryRule[]> {
  const rows = await db
    .select({ merchantPattern: categoryRule.merchantPattern, category: categoryRule.category })
    .from(categoryRule)
    .where(eq(categoryRule.userId, userId))

  return rows
}

export async function upsertCategoryRule(
  userId: string,
  description: string,
  category: string
): Promise<void> {
  const merchantPattern = deriveRulePattern(description)
  if (!merchantPattern) return

  const now = new Date()
  await db
    .insert(categoryRule)
    .values({
      id: crypto.randomUUID(),
      userId,
      merchantPattern,
      category,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [categoryRule.userId, categoryRule.merchantPattern],
      set: { category, updatedAt: now },
    })
}

import { z } from 'zod'
import { isoDate, isoMonth as month } from '@/lib/validation'

const amount = z.string().regex(/^\d+(\.\d{1,4})?$/)
const positiveAmount = amount.refine((v) => parseFloat(v) > 0, 'Amount must be positive')
// isoDate/isoMonth imported from lib/validation (real calendar checks)

export const backupExpenseSchema = z.object({
  id: z.string().min(1).max(100),
  amount: positiveAmount,
  category: z.string().min(1).max(50),
  description: z.string().max(500).nullish(),
  date: isoDate,
  paymentMethod: z.string().max(50).nullish(),
  // Carried so a restore doesn't lose dedupe state (re-import would then
  // duplicate every expense) or household assignments.
  importHash: z.string().max(128).nullish(),
  householdId: z.string().max(100).nullish(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
})

export const backupBudgetSchema = z.object({
  id: z.string().min(1).max(100),
  category: z.string().min(1).max(50),
  limit: positiveAmount,
  month,
  alerts: z.boolean().nullish(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
})

export const backupIncomeSchema = z.object({
  id: z.string().min(1).max(100),
  amount: positiveAmount,
  importHash: z.string().max(128).nullish(),
  source: z.string().min(1).max(100),
  date: isoDate,
  description: z.string().max(500).nullish(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
})

export const backupGoalSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().min(1).max(100),
  targetAmount: positiveAmount,
  currentAmount: amount.nullish(),
  deadline: isoDate.nullish(),
  category: z.string().max(50).nullish(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
})

export const backupDataSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string(),
  expenses: z.array(backupExpenseSchema).max(20000),
  budgets: z.array(backupBudgetSchema).max(5000),
  income: z.array(backupIncomeSchema).max(20000),
  goals: z.array(backupGoalSchema).max(1000),
})

export type BackupData = z.infer<typeof backupDataSchema>

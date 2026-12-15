export type Plan = 'free' | 'pro'

export interface PlanLimits {
  accounts: number
  transactionsPerMonth: number
  import: boolean
  households: number
  encryptedBackup: boolean
}

export const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  free: {
    accounts: 2,
    transactionsPerMonth: 100,
    import: false,
    households: 0,
    encryptedBackup: false,
  },
  pro: {
    accounts: Number.POSITIVE_INFINITY,
    transactionsPerMonth: Number.POSITIVE_INFINITY,
    import: true,
    households: Number.POSITIVE_INFINITY,
    encryptedBackup: true,
  },
}

export const PRO_PRICE_INR = { monthly: 149, yearly: 1499 }

export function normalizePlan(plan: string | null | undefined): Plan {
  return plan === 'pro' ? 'pro' : 'free'
}

export function limitsFor(plan: string | null | undefined): PlanLimits {
  return PLAN_LIMITS[normalizePlan(plan)]
}

export interface LimitCheck {
  allowed: boolean
  limit: number
  used: number
  remaining: number
  reason?: string
}

export function checkImport(plan: string | null | undefined): LimitCheck {
  const limits = limitsFor(plan)
  return limits.import
    ? { allowed: true, limit: Infinity, used: 0, remaining: Infinity }
    : {
        allowed: false,
        limit: 0,
        used: 0,
        remaining: 0,
        reason: 'Bank import is a Pro feature. Upgrade to import statements.',
      }
}

export function checkTransactionLimit(
  plan: string | null | undefined,
  used: number,
  adding = 1
): LimitCheck {
  const limit = limitsFor(plan).transactionsPerMonth
  const remaining = Math.max(0, limit - used)
  return {
    allowed: used + adding <= limit,
    limit,
    used,
    remaining,
    reason:
      used + adding <= limit
        ? undefined
        : `Free plan allows ${limit} transactions per month. Upgrade to Pro for unlimited transactions.`,
  }
}

export function checkAccountLimit(
  plan: string | null | undefined,
  existingAccounts: number | string[]
): LimitCheck {
  const limit = limitsFor(plan).accounts
  const used = Array.isArray(existingAccounts) ? existingAccounts.length : existingAccounts
  return {
    allowed: used <= limit,
    limit,
    used,
    remaining: Math.max(0, limit - used),
    reason:
      used <= limit
        ? undefined
        : `Free plan supports ${limit} accounts. Upgrade to Pro for unlimited accounts.`,
  }
}

export function checkHouseholdLimit(
  plan: string | null | undefined,
  existingHouseholds: number
): LimitCheck {
  const limit = limitsFor(plan).households
  return {
    allowed: existingHouseholds < limit,
    limit,
    used: existingHouseholds,
    remaining: Math.max(0, limit - existingHouseholds),
    reason:
      existingHouseholds < limit
        ? undefined
        : 'Shared household budgets are a Pro feature. Upgrade to create or join a household.',
  }
}

export function usagePercent(used: number, limit: number): number {
  if (!Number.isFinite(limit)) return 0
  if (limit <= 0) return 100
  return Math.min(100, Math.round((used / limit) * 100))
}

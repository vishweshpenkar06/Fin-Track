import { describe, it, expect } from 'vitest'
import {
  checkAccountLimit,
  checkHouseholdLimit,
  checkImport,
  checkTransactionLimit,
  limitsFor,
  normalizePlan,
  PRO_PRICE_INR,
  usagePercent,
} from '@/lib/billing/limits'

describe('Plan limits', () => {
  it('normalizes unknown plans to free', () => {
    expect(normalizePlan('pro')).toBe('pro')
    expect(normalizePlan(undefined)).toBe('free')
    expect(normalizePlan('enterprise')).toBe('free')
  })

  it('blocks import on free and allows it on pro', () => {
    expect(checkImport('free').allowed).toBe(false)
    expect(checkImport('pro').allowed).toBe(true)
  })

  it('enforces 100 transactions per month on free', () => {
    expect(checkTransactionLimit('free', 99, 1).allowed).toBe(true)
    expect(checkTransactionLimit('free', 100, 1).allowed).toBe(false)
    expect(checkTransactionLimit('free', 100, 0).allowed).toBe(true)
    expect(checkTransactionLimit('pro', 10000, 100).allowed).toBe(true)
  })

  it('enforces two accounts on free', () => {
    expect(checkAccountLimit('free', ['hdfc', 'icici']).allowed).toBe(true)
    expect(checkAccountLimit('free', ['hdfc', 'icici', 'axis']).allowed).toBe(false)
    expect(checkAccountLimit('pro', ['a', 'b', 'c']).allowed).toBe(true)
  })

  it('allows one household only on pro', () => {
    expect(checkHouseholdLimit('free', 0).allowed).toBe(false)
    expect(checkHouseholdLimit('pro', 0).allowed).toBe(true)
    expect(checkHouseholdLimit('pro', 2).allowed).toBe(true)
  })

  it('computes usage percentages', () => {
    expect(usagePercent(50, 100)).toBe(50)
    expect(usagePercent(200, 100)).toBe(100)
    expect(usagePercent(10, Infinity)).toBe(0)
  })

  it('keeps pricing in the specified INR range', () => {
    expect(limitsFor('pro').import).toBe(true)
    expect(PRO_PRICE_INR.monthly).toBeGreaterThanOrEqual(99)
    expect(PRO_PRICE_INR.monthly).toBeLessThanOrEqual(199)
  })
})

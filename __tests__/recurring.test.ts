import { describe, it, expect } from 'vitest'
import {
  daysUntil,
  detectRecurring,
  monthlyEquivalent,
  type RecurringInput,
} from '@/lib/ai/recurring'

const FIXTURE: RecurringInput[] = [
  { id: 'n1', date: '2026-01-07', amount: 649, description: 'NETFLIX INDIA MONTHLY', category: 'Entertainment' },
  { id: 'n2', date: '2026-02-07', amount: 649, description: 'NETFLIX INDIA MONTHLY', category: 'Entertainment' },
  { id: 'n3', date: '2026-03-07', amount: 649, description: 'NETFLIX INDIA MONTHLY', category: 'Entertainment' },
  { id: 'n4', date: '2026-04-07', amount: 649, description: 'NETFLIX INDIA MONTHLY', category: 'Entertainment' },
  { id: 's1', date: '2026-01-15', amount: 119, description: 'SPOTIFY INDIA', category: 'Entertainment' },
  { id: 's2', date: '2026-02-15', amount: 119, description: 'SPOTIFY INDIA', category: 'Entertainment' },
  { id: 's3', date: '2026-03-15', amount: 119, description: 'SPOTIFY INDIA', category: 'Entertainment' },
  { id: 's4', date: '2026-04-15', amount: 119, description: 'SPOTIFY INDIA', category: 'Entertainment' },
  { id: 'r1', date: '2026-01-01', amount: 18000, description: 'RENT PAYMENT LANDLORD', category: 'Rent' },
  { id: 'r2', date: '2026-02-01', amount: 18000, description: 'RENT PAYMENT LANDLORD', category: 'Rent' },
  { id: 'r3', date: '2026-03-01', amount: 18000, description: 'RENT PAYMENT LANDLORD', category: 'Rent' },
  { id: 'r4', date: '2026-04-01', amount: 18000, description: 'RENT PAYMENT LANDLORD', category: 'Rent' },
  { id: 'i1', date: '2024-05-10', amount: 12000, description: 'STAR HEALTH INSURANCE PREMIUM', category: 'Insurance' },
  { id: 'i2', date: '2025-05-10', amount: 12000, description: 'STAR HEALTH INSURANCE PREMIUM', category: 'Insurance' },
  { id: 'i3', date: '2026-05-10', amount: 12000, description: 'STAR HEALTH INSURANCE PREMIUM', category: 'Insurance' },
  { id: 'o1', date: '2026-01-03', amount: 1299, description: 'AMAZON ORDER 111', category: 'Shopping' },
  { id: 'o2', date: '2026-02-20', amount: 499, description: 'AMAZON ORDER 222', category: 'Shopping' },
  { id: 'o3', date: '2026-04-02', amount: 2200, description: 'AMAZON ORDER 333', category: 'Shopping' },
  { id: 'o4', date: '2026-01-09', amount: 380, description: 'UBER RIDE 444', category: 'Transport' },
  { id: 'o5', date: '2026-02-14', amount: 420, description: 'UBER RIDE 555', category: 'Transport' },
  { id: 'o6', date: '2026-03-27', amount: 410, description: 'UBER RIDE 666', category: 'Transport' },
]

const detect = () => detectRecurring(FIXTURE, '2026-04-20')

describe('Recurring detection', () => {
  it('detects monthly subscriptions and rent', () => {
    const detected = detect()
    const byMerchant = new Map(detected.map((item) => [item.merchantPattern, item]))

    expect(byMerchant.has('netflix monthly')).toBe(true)
    expect(byMerchant.get('netflix monthly')?.frequency).toBe('monthly')
    expect(byMerchant.get('netflix monthly')?.averageAmount).toBe(649)
    expect(byMerchant.get('netflix monthly')?.nextExpectedDate).toBe('2026-05-07')

    expect(byMerchant.get('spotify')?.frequency).toBe('monthly')
    expect(byMerchant.get('rent landlord')?.frequency).toBe('monthly')
  })

  it('detects yearly insurance', () => {
    const insurance = detect().find((item) => item.merchantPattern.includes('star health'))
    expect(insurance?.frequency).toBe('yearly')
    expect(insurance?.nextExpectedDate).toBe('2027-05-10')
  })

  it('does not flag one-off purchases as recurring', () => {
    const detected = detect()
    expect(detected.some((item) => item.merchantPattern.startsWith('amazon'))).toBe(false)
    expect(detected.some((item) => item.merchantPattern.startsWith('uber'))).toBe(false)
  })

  it('requires at least three occurrences', () => {
    const detected = detectRecurring(FIXTURE.slice(0, 2), '2026-04-20')
    expect(detected).toHaveLength(0)
  })

  it('keeps transaction ids for the detected series', () => {
    const netflix = detect().find((item) => item.merchantPattern === 'netflix monthly')
    expect(netflix?.transactionIds).toEqual(['n1', 'n2', 'n3', 'n4'])
    expect(netflix?.confidence).toBeGreaterThanOrEqual(60)
  })

  it('handles weekly intervals', () => {
    const weekly: RecurringInput[] = [
      { date: '2026-03-01', amount: 210, description: 'MILK DELIVERY', category: 'Groceries' },
      { date: '2026-03-08', amount: 210, description: 'MILK DELIVERY', category: 'Groceries' },
      { date: '2026-03-15', amount: 210, description: 'MILK DELIVERY', category: 'Groceries' },
      { date: '2026-03-22', amount: 210, description: 'MILK DELIVERY', category: 'Groceries' },
    ]
    const detected = detectRecurring(weekly, '2026-03-25')
    expect(detected[0].frequency).toBe('weekly')
  })

  it('does not group wildly different amounts', () => {
    const amounts: RecurringInput[] = [
      { date: '2026-01-05', amount: 100, description: 'CORNER STORE', category: 'Groceries' },
      { date: '2026-02-05', amount: 900, description: 'CORNER STORE', category: 'Groceries' },
      { date: '2026-03-05', amount: 2500, description: 'CORNER STORE', category: 'Groceries' },
    ]
    expect(detectRecurring(amounts, '2026-03-10')).toHaveLength(0)
  })
})

describe('Recurring helpers', () => {
  it('computes monthly equivalents', () => {
    expect(monthlyEquivalent(100, 'monthly')).toBe(100)
    expect(monthlyEquivalent(1200, 'yearly')).toBe(100)
    expect(monthlyEquivalent(7, 'weekly')).toBeCloseTo(30.33, 1)
  })

  it('computes days until a date', () => {
    expect(daysUntil('2026-04-23', '2026-04-20')).toBe(3)
    expect(daysUntil('2026-04-18', '2026-04-20')).toBe(-2)
  })
})

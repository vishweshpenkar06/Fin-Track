import { describe, it, expect } from 'vitest'
import { suggestCategory, getSuggestionConfidence } from '@/lib/ai/categorizer'
import { deriveRulePattern, normalizeMerchant, sameMerchant } from '@/lib/ai/normalize-merchant'
import { applyRules } from '@/lib/ai/rules'
import { LABELED_TRANSACTIONS } from './fixtures/labeled'

describe('Merchant normalization', () => {
  it('strips UPI handles, card numbers, and bank noise', () => {
    expect(normalizeMerchant('UPI/SWIGGY/1234567890/PAYMENT@okhdfc')).toBe('swiggy')
    expect(normalizeMerchant('POS 411122223333 SWIGGY BANGALORE')).toBe('swiggy')
  })

  it('strips company suffixes and cities', () => {
    expect(
      normalizeMerchant('AMAZON PAY INDIA PRIVATE LIMITED MUMBAI')
    ).toBe('amazon pay')
  })

  it('derives a stable rule pattern', () => {
    expect(deriveRulePattern('UPI/Netflix India/998877@okicici')).toBe('netflix')
  })

  it('matches the same merchant with noisy references', () => {
    expect(sameMerchant('UPI/SWIGGY/112233', 'Swiggy Order 998877')).toBe(true)
  })
})

describe('User rules', () => {
  it('applies the longest matching rule before keywords', () => {
    const match = applyRules('NETFLIX INDIA MONTHLY', [
      { merchantPattern: 'netflix', category: 'Entertainment' },
      { merchantPattern: 'netflix monthly', category: 'Subscriptions' },
    ])
    expect(match?.category).toBe('Subscriptions')
  })

  it('lets a correction override keyword categorization', () => {
    const rules = [{ merchantPattern: 'netflix', category: 'Subscriptions' }]
    expect(suggestCategory('Netflix monthly', rules)).toBe('Subscriptions')
    expect(getSuggestionConfidence('Netflix monthly', rules)).toBe(1)
  })

  it('does not apply unrelated rules', () => {
    const rules = [{ merchantPattern: 'bigbasket', category: 'Groceries' }]
    expect(suggestCategory('Netflix monthly', rules)).toBe('Entertainment')
  })
})

describe('Categorization accuracy', () => {
  it('meets 80% accuracy on the 200-row labeled set', () => {
    const failures: string[] = []
    let correct = 0

    for (const row of LABELED_TRANSACTIONS) {
      const predicted = suggestCategory(row.description) ?? 'Other'
      if (predicted === row.expected) correct++
      else failures.push(`${row.description} -> ${predicted} (expected ${row.expected})`)
    }

    const accuracy = correct / LABELED_TRANSACTIONS.length
    expect(LABELED_TRANSACTIONS).toHaveLength(200)
    expect(accuracy, `Misses:\n${failures.join('\n')}`).toBeGreaterThanOrEqual(0.8)
  })
})

import { describe, it, expect } from 'vitest'
import { formatMoney, currencySymbol, normalizeCurrency } from '@/lib/format'

describe('formatMoney (Sprint 06)', () => {
  it('formats INR with Indian grouping', () => {
    const out = formatMoney(125000, 'INR')
    expect(out).toContain('1,25,000')
    expect(out).toContain('₹')
  })
  it('formats USD and EUR in their currencies', () => {
    expect(formatMoney(1234.5, 'USD')).toContain('$')
    expect(formatMoney(1234.5, 'EUR')).toContain('€')
  })
  it('falls back to INR for missing/invalid codes', () => {
    expect(normalizeCurrency(null)).toBe('INR')
    expect(normalizeCurrency('')).toBe('INR')
    expect(normalizeCurrency('usd')).toBe('USD')
    expect(formatMoney(10, 'XYZ!')).toContain('₹')
  })
  it('never throws on NaN', () => {
    expect(() => formatMoney(NaN, 'INR')).not.toThrow()
  })
  it('currencySymbol resolves symbols', () => {
    expect(currencySymbol('INR')).toBe('₹')
    expect(currencySymbol('USD')).toBe('$')
  })
})

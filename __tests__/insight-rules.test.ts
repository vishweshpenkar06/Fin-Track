import { describe, it, expect } from 'vitest'
import { buildInsights, type InsightTransaction } from '@/lib/ai/insight-rules'
import { numbersAreSupported } from '@/lib/ai/gemini'

const TODAY = '2026-04-20'

function transaction(
  id: string,
  date: string,
  amount: number,
  category: string,
  description = ''
): InsightTransaction {
  return { id, date, amount, category, description: description || category }
}

const EXPENSES: InsightTransaction[] = [
  transaction('d1', '2026-04-01', 200, 'Dining', 'Swiggy order'),
  transaction('d2', '2026-04-05', 300, 'Dining', 'Zomato dinner'),
  transaction('d3', '2026-04-10', 100, 'Dining', 'Starbucks coffee'),
  transaction('g1', '2026-04-02', 1000, 'Groceries', 'BigBasket'),
  transaction('e1', '2026-04-03', 300, 'Entertainment', 'Netflix monthly'),
  ...Array.from({ length: 10 }, (_, index) =>
    transaction(`h${index}`, `2026-04-${String(index + 1).padStart(2, '0')}`, 100, 'Healthcare')
  ),
  transaction('h-anomaly', '2026-04-15', 5000, 'Healthcare', 'Hospital bill'),
  ...Array.from({ length: 5 }, (_, index) =>
    transaction(`p${index}`, `2026-03-${String(index + 1).padStart(2, '0')}`, 300, 'Groceries')
  ),
]

const INPUT = {
  expenses: EXPENSES,
  incomes: [
    { date: '2026-04-01', amount: 5000 },
    { date: '2026-03-01', amount: 5000 },
  ],
  budgets: [{ category: 'Dining', limit: 500, month: '2026-04' }],
  recurring: [
    {
      merchantPattern: 'netflix',
      category: 'Entertainment',
      averageAmount: 649,
      monthlyAmount: 649,
      frequency: 'monthly',
    },
    {
      merchantPattern: 'spotify',
      category: 'Entertainment',
      averageAmount: 119,
      monthlyAmount: 119,
      frequency: 'monthly',
    },
  ],
  today: TODAY,
}

describe('Deterministic AI insights', () => {
  it('builds a monthly narrative with numbers and citations', () => {
    const insights = buildInsights(INPUT)
    const narrative = insights.find((insight) => insight.type === 'narrative')

    expect(narrative).toBeDefined()
    expect(narrative?.description).toContain('₹')
    expect(narrative?.description).toContain('Savings rate')
    expect(narrative?.evidence.length).toBeGreaterThanOrEqual(3)
    expect(narrative?.evidence.some((item) => item.href === '/expenses')).toBe(true)
  })

  it('reports spending change vs last month', () => {
    const narrative = buildInsights(INPUT).find((insight) => insight.type === 'narrative')
    expect(narrative?.description).toMatch(/higher|lower|flat|No spending/i)
  })

  it('detects anomalies with a transaction citation', () => {
    const anomaly = buildInsights(INPUT)
      .filter((insight) => insight.type === 'anomaly')
      .find((insight) => insight.amount === 5000)
    expect(anomaly).toBeDefined()
    expect(anomaly?.evidence[0].transactionIds).toContain('h-anomaly')
  })

  it('provides a specific savings amount', () => {
    const suggestion = buildInsights(INPUT).find((insight) => insight.type === 'suggestion')
    expect(suggestion?.title).toMatch(/save ₹\d+/i)
    expect(suggestion?.description).toContain('10%')
    expect(suggestion?.evidence.length).toBeGreaterThan(0)
  })

  it('reports recurring subscription cost', () => {
    const subscription = buildInsights(INPUT).find((insight) => insight.type === 'subscription')
    expect(subscription?.amount).toBe(768)
    expect(subscription?.evidence.some((item) => item.href === '/recurring')).toBe(true)
  })

  it('flags over-budget categories with numbers', () => {
    const budget = buildInsights(INPUT).find((insight) => insight.type === 'budget')
    expect(budget?.title).toContain('Dining')
    expect(budget?.description).toContain('₹100')
  })

  it('returns no insights without expenses', () => {
    expect(buildInsights({ ...INPUT, expenses: [], incomes: [], recurring: [], budgets: [] })).toEqual([])
  })

  it('cites every insight', () => {
    for (const insight of buildInsights(INPUT)) {
      expect(insight.evidence.length, insight.title).toBeGreaterThan(0)
    }
  })
})

describe('Optional narration guard', () => {
  it('accepts only numbers present in the deterministic summary', () => {
    expect(numbersAreSupported('You spent ₹1,900 this month.', [1900])).toBe(true)
    expect(numbersAreSupported('You spent ₹9,999 this month.', [1900])).toBe(false)
    expect(numbersAreSupported('Your April 2026 report is ready.', [1900])).toBe(true)
  })
})

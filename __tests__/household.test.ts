import { describe, it, expect } from 'vitest'
import { computeSettlement } from '@/lib/household/settle'

const members = [
  { userId: 'a', name: 'Asha' },
  { userId: 'b', name: 'Bharat' },
]

describe('Household settlement', () => {
  it('splits equally and reports who owes whom', () => {
    const summary = computeSettlement(members, [{ userId: 'a', amount: 1000 }])

    expect(summary.total).toBe(1000)
    expect(summary.balances.find((balance) => balance.userId === 'a')?.balance).toBe(500)
    expect(summary.balances.find((balance) => balance.userId === 'b')?.balance).toBe(-500)
    expect(summary.transfers).toEqual([
      { fromUserId: 'b', fromName: 'Bharat', toUserId: 'a', toName: 'Asha', amount: 500 },
    ])
  })

  it('supports custom split weights', () => {
    const summary = computeSettlement(
      [
        { userId: 'a', name: 'Asha', weight: 2 },
        { userId: 'b', name: 'Bharat', weight: 1 },
      ],
      [
        { userId: 'a', amount: 600 },
        { userId: 'b', amount: 300 },
      ]
    )

    expect(summary.balances.find((balance) => balance.userId === 'a')?.share).toBe(600)
    expect(summary.balances.find((balance) => balance.userId === 'b')?.share).toBe(300)
    expect(summary.transfers).toHaveLength(0)
  })

  it('settles across three members', () => {
    const summary = computeSettlement(
      [
        { userId: 'a', name: 'Asha' },
        { userId: 'b', name: 'Bharat' },
        { userId: 'c', name: 'Chitra' },
      ],
      [
        { userId: 'a', amount: 300 },
        { userId: 'b', amount: 300 },
        { userId: 'c', amount: 300 },
      ]
    )

    expect(summary.total).toBe(900)
    expect(summary.transfers).toHaveLength(0)
  })

  it('rounds pennies without breaking settlement', () => {
    const summary = computeSettlement(
      [
        { userId: 'a', name: 'Asha' },
        { userId: 'b', name: 'Bharat' },
        { userId: 'c', name: 'Chitra' },
      ],
      [{ userId: 'a', amount: 100 }]
    )

    const owed = summary.transfers.reduce((sum, transfer) => sum + transfer.amount, 0)
    expect(owed).toBeCloseTo(66.66, 2)
    expect(summary.transfers.every((transfer) => transfer.toUserId === 'a')).toBe(true)
  })

  it('returns an empty summary without members', () => {
    expect(computeSettlement([], [])).toEqual({ total: 0, balances: [], transfers: [] })
  })
})

describe('Settlement cent allocation (Sprint 06 regression)', () => {
  it('shares sum exactly to the total (100 split 3 ways)', async () => {
    const { computeSettlement } = await import('@/lib/household/settle')
    const summary = computeSettlement(
      [
        { userId: 'a', name: 'A' },
        { userId: 'b', name: 'B' },
        { userId: 'c', name: 'C' },
      ],
      [{ userId: 'a', amount: 100 }]
    )
    const shareSum = summary.balances.reduce((s, b) => s + b.share, 0)
    expect(Math.round(shareSum * 100) / 100).toBe(100)
    const balanceSum = summary.balances.reduce((s, b) => s + b.balance, 0)
    expect(Math.round(balanceSum * 100) / 100).toBe(0)
    const transferSum = summary.transfers.reduce((s, t) => s + t.amount, 0)
    expect(Math.round(transferSum * 100) / 100).toBe(66.66) // A absorbs the extra cent of share
  })
})

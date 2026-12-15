export interface SettlementMember {
  userId: string
  name: string
  weight?: number
}

export interface SettlementExpense {
  userId: string
  amount: number
}

export interface MemberBalance {
  userId: string
  name: string
  paid: number
  share: number
  balance: number
}

export interface SettlementTransfer {
  fromUserId: string
  fromName: string
  toUserId: string
  toName: string
  amount: number
}

export interface SettlementSummary {
  total: number
  balances: MemberBalance[]
  transfers: SettlementTransfer[]
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}

export function computeSettlement(
  members: SettlementMember[],
  expenses: SettlementExpense[]
): SettlementSummary {
  if (members.length === 0) {
    return { total: 0, balances: [], transfers: [] }
  }

  const weights = members.map((member) => Math.max(0, member.weight ?? 1))
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0)
  const total = round(expenses.reduce((sum, expense) => sum + expense.amount, 0))
  const paidBy = new Map<string, number>()

  for (const expense of expenses) {
    paidBy.set(expense.userId, (paidBy.get(expense.userId) ?? 0) + expense.amount)
  }

  // Largest-remainder split in integer cents so shares sum exactly to the
  // total; independently rounding each share left a residual cent forever
  // unsettled (e.g. ₹100 split 3 ways summed to ₹99.99).
  const totalCents = Math.round(total * 100)
  const shareCents = new Array<number>(members.length).fill(0)
  if (totalWeight > 0 && totalCents > 0) {
    const exact = members.map((_, index) => (totalCents * weights[index]) / totalWeight)
    const floored = exact.map((value) => Math.floor(value))
    let remainder = totalCents - floored.reduce((sum, value) => sum + value, 0)
    floored.forEach((value, index) => {
      shareCents[index] = value
    })
    const byRemainder = exact
      .map((value, index) => ({ index, frac: value - Math.floor(value) }))
      .sort((a, b) => b.frac - a.frac || a.index - b.index)
    for (const { index } of byRemainder) {
      if (remainder <= 0) break
      shareCents[index]++
      remainder--
    }
  }

  const balances: MemberBalance[] = members.map((member, index) => {
    const paid = round(paidBy.get(member.userId) ?? 0)
    const share = shareCents[index] / 100
    return {
      userId: member.userId,
      name: member.name,
      paid,
      share,
      balance: round(paid - share),
    }
  })

  const creditors = balances
    .filter((balance) => balance.balance > 0.009)
    .map((balance) => ({ ...balance }))
    .sort((a, b) => b.balance - a.balance)
  const debtors = balances
    .filter((balance) => balance.balance < -0.009)
    .map((balance) => ({ ...balance, balance: -balance.balance }))
    .sort((a, b) => b.balance - a.balance)

  const transfers: SettlementTransfer[] = []
  let creditorIndex = 0
  let debtorIndex = 0

  while (creditorIndex < creditors.length && debtorIndex < debtors.length) {
    const creditor = creditors[creditorIndex]
    const debtor = debtors[debtorIndex]
    const amount = round(Math.min(creditor.balance, debtor.balance))

    if (amount > 0) {
      transfers.push({
        fromUserId: debtor.userId,
        fromName: debtor.name,
        toUserId: creditor.userId,
        toName: creditor.name,
        amount,
      })
    }

    creditor.balance = round(creditor.balance - amount)
    debtor.balance = round(debtor.balance - amount)

    if (creditor.balance <= 0.009) creditorIndex++
    if (debtor.balance <= 0.009) debtorIndex++
  }

  return { total, balances, transfers }
}

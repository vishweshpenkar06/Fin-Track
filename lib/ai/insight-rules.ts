import { formatLocalDate } from '@/lib/date-utils'
import { formatMoney } from '@/lib/format'
import { detectSpendingAnomalies, predictNextMonthSpending } from './predictor'
import type { AIInsight, InsightEvidence } from './insight-types'

export interface InsightTransaction {
  id: string
  date: string
  amount: number
  description: string
  category: string
}

export interface InsightIncome {
  date: string
  amount: number
}

export interface InsightBudget {
  category: string
  limit: number
  month: string
}

export interface InsightRecurring {
  merchantPattern: string
  category: string
  averageAmount: number
  monthlyAmount: number
  frequency: string
}

export interface InsightInput {
  expenses: InsightTransaction[]
  incomes: InsightIncome[]
  budgets: InsightBudget[]
  recurring: InsightRecurring[]
  today?: string
  /** Display currency for money strings (Sprint 06); defaults to INR. */
  currency?: string
}

const DISCRETIONARY = ['Dining', 'Entertainment', 'Shopping', 'Subscriptions', 'Transport']

function monthKey(date: string): string {
  return date.slice(0, 7)
}

function previousMonth(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number)
  const date = new Date(Date.UTC(year, monthNumber - 2, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function sum(transactions: InsightTransaction[]): number {
  return transactions.reduce((total, transaction) => total + transaction.amount, 0)
}

function expenseHref(category: string): string {
  return `/expenses?category=${encodeURIComponent(category)}`
}

function categoryTotals(transactions: InsightTransaction[]): Map<string, { total: number; count: number }> {
  const totals = new Map<string, { total: number; count: number }>()
  for (const transaction of transactions) {
    const current = totals.get(transaction.category) ?? { total: 0, count: 0 }
    current.total += transaction.amount
    current.count++
    totals.set(transaction.category, current)
  }
  return totals
}

export function buildInsights(input: InsightInput): AIInsight[] {
  const money = (value: number): string => formatMoney(value, input.currency ?? 'INR')
  const today = input.today ?? formatLocalDate(new Date())
  const month = today.slice(0, 7)
  const lastMonth = previousMonth(month)
  const insights: AIInsight[] = []

  const current = input.expenses.filter((transaction) => monthKey(transaction.date) === month)
  const previous = input.expenses.filter((transaction) => monthKey(transaction.date) === lastMonth)
  const currentTotal = sum(current)
  const previousTotal = sum(previous)
  const currentIncome = input.incomes
    .filter((entry) => monthKey(entry.date) === month)
    .reduce((total, entry) => total + entry.amount, 0)

  const changePercent =
    previousTotal > 0 ? Math.round(((currentTotal - previousTotal) / previousTotal) * 100) : 0
  const changeText =
    previousTotal === 0
      ? 'No spending recorded last month to compare.'
      : changePercent === 0
        ? 'Spending is flat vs last month.'
        : `Spending is ${Math.abs(changePercent)}% ${changePercent > 0 ? 'higher' : 'lower'} than last month.`

  const top = [...categoryTotals(current).entries()]
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 5)

  if (current.length > 0) {
    const savingsRate =
      currentIncome > 0 ? Math.round(((currentIncome - currentTotal) / currentIncome) * 100) : null
    const savingsText =
      savingsRate === null
        ? 'No income recorded this month, so savings rate is unavailable.'
        : `Savings rate is ${savingsRate}% (${money(currentIncome - currentTotal)} kept of ${money(currentIncome)} income).`

    const evidence: InsightEvidence[] = [
      {
        label: `${month} expenses`,
        value: `${money(currentTotal)} across ${current.length} transactions`,
        href: '/expenses',
      },
      {
        label: `${lastMonth} expenses`,
        value: `${money(previousTotal)} across ${previous.length} transactions`,
      },
      {
        label: `${month} income`,
        value: money(currentIncome),
        href: '/dashboard',
      },
      ...top.slice(0, 3).map(([category, totals]) => ({
        label: `Top category: ${category}`,
        value: `${money(totals.total)} across ${totals.count} transactions`,
        href: expenseHref(category),
      })),
    ]

    insights.push({
      type: 'narrative',
      title: `${month} spending summary`,
      description: `You spent ${money(currentTotal)} across ${current.length} transactions this month. ${changeText} ${
        top.length > 0
          ? `Largest categories: ${top
              .slice(0, 3)
              .map(([category, totals]) => `${category} ${money(totals.total)}`)
              .join(', ')}.`
          : ''
      } ${savingsText}`,
      severity:
        savingsRate !== null && savingsRate < 0
          ? 'alert'
          : previousTotal > 0 && changePercent > 20
            ? 'warning'
            : 'info',
      amount: currentTotal,
      evidence,
    })
  }

  const monthlyTotals = new Map<string, number>()
  for (const transaction of input.expenses) {
    const key = monthKey(transaction.date)
    monthlyTotals.set(key, (monthlyTotals.get(key) ?? 0) + transaction.amount)
  }
  const monthlyData = [...monthlyTotals.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, total]) => ({ month: key, total }))

  if (monthlyData.length >= 2) {
    const prediction = predictNextMonthSpending(monthlyData)
    if (prediction.confidence >= 30) {
      insights.push({
        type: 'prediction',
        title: 'Next month forecast',
        description: `Based on ${monthlyData.length} months of transactions, next month is projected at ${money(
          prediction.predictedAmount
        )}. Spending is ${prediction.trend} (${prediction.changePercent > 0 ? '+' : ''}${
          prediction.changePercent
        }%).`,
        severity: prediction.trend === 'increasing' ? 'warning' : 'info',
        amount: prediction.predictedAmount,
        confidence: prediction.confidence,
        evidence: monthlyData.map((entry) => ({
          label: entry.month,
          value: money(entry.total),
          href: '/expenses',
        })),
      })
    }
  }

  const anomalies = detectSpendingAnomalies(
    input.expenses.map((transaction) => ({
      id: transaction.id,
      date: transaction.date,
      amount: transaction.amount,
      category: transaction.category,
    }))
  )

  for (const anomaly of anomalies.slice(0, 3)) {
    const source = input.expenses.find(
      (transaction) =>
        (anomaly.id && transaction.id === anomaly.id) ||
        (!anomaly.id &&
          transaction.date === anomaly.date &&
          transaction.amount === anomaly.amount &&
          transaction.category === anomaly.category)
    )

    insights.push({
      type: 'anomaly',
      title: 'Unusual transaction',
      description: `${money(anomaly.amount)} at ${
        source?.description ?? anomaly.category
      } on ${anomaly.date} is ${Math.abs(anomaly.zScore).toFixed(1)} standard deviations above your typical ${
        anomaly.category
      } spend.`,
      severity: 'alert',
      category: anomaly.category,
      amount: anomaly.amount,
      evidence: [
        {
          label: 'Transaction',
          value: `${anomaly.date} · ${money(anomaly.amount)} · ${anomaly.category}`,
          href: expenseHref(anomaly.category),
          transactionIds: source ? [source.id] : undefined,
        },
      ],
    })
  }

  const discretionary = [...categoryTotals(current).entries()]
    .filter(([category]) => DISCRETIONARY.includes(category))
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 3)

  if (discretionary.length > 0) {
    const savings = discretionary.map(([category, totals]) => ({
      category,
      amount: Math.round(totals.total * 0.1),
      total: totals.total,
    }))
    const potential = savings.reduce((total, entry) => total + entry.amount, 0)

    if (potential >= 10) {
      insights.push({
        type: 'suggestion',
        title: `Where can I save ${money(potential)}?`,
        description: `Trim ${savings
          .map((entry) => `${entry.category} by 10% (${money(entry.amount)})`)
          .join(', ')}. That is ${money(potential)} per month, or ${money(potential * 12)} per year.`,
        severity: 'info',
        amount: potential,
        confidence: 75,
        evidence: savings.map((entry) => ({
          label: entry.category,
          value: `${money(entry.total)} this month · 10% = ${money(entry.amount)}`,
          href: expenseHref(entry.category),
        })),
      })
    }
  }

  if (input.recurring.length > 0) {
    const monthlyTotal = input.recurring.reduce((total, item) => total + item.monthlyAmount, 0)
    const subscriptionSpend = current
      .filter((transaction) => ['Entertainment', 'Subscriptions'].includes(transaction.category))
      .reduce((total, transaction) => total + transaction.amount, 0)
    const priorMonths = input.expenses.filter((transaction) => {
      const key = monthKey(transaction.date)
      return key < month && ['Entertainment', 'Subscriptions'].includes(transaction.category)
    })
    const priorMonthlyAverage =
      priorMonths.length > 0 ? sum(priorMonths) / Math.max(1, new Set(priorMonths.map((row) => monthKey(row.date))).size) : 0
    const creepPercent =
      priorMonthlyAverage > 0
        ? Math.round(((subscriptionSpend - priorMonthlyAverage) / priorMonthlyAverage) * 100)
        : 0

    const creeping = creepPercent >= 10 && subscriptionSpend >= 100

    insights.push({
      type: 'subscription',
      title: creeping ? 'Subscription creep detected' : 'Recurring subscriptions',
      description: creeping
        ? `Entertainment and subscription spending is ${money(subscriptionSpend)} this month, ${creepPercent}% above your usual ${money(
            priorMonthlyAverage
          )}. Active recurring bills total ${money(monthlyTotal)}/month (${money(monthlyTotal * 12)}/year).`
        : `${input.recurring.length} recurring ${
            input.recurring.length === 1 ? 'bill costs' : 'bills cost'
          } ${money(monthlyTotal)}/month (${money(monthlyTotal * 12)}/year). Largest: ${
            [...input.recurring].sort((a, b) => b.monthlyAmount - a.monthlyAmount)[0].merchantPattern
          }.`,
      severity: creeping ? 'warning' : 'info',
      amount: monthlyTotal,
      evidence: [
        ...input.recurring.slice(0, 5).map((item) => ({
          label: item.merchantPattern,
          value: `${money(item.averageAmount)} / ${item.frequency} · ${item.category}`,
          href: '/recurring',
        })),
        ...(priorMonthlyAverage > 0
          ? [
              {
                label: 'Prior subscription average',
                value: `${money(priorMonthlyAverage)} per month`,
                href: expenseHref('Subscriptions'),
              },
            ]
          : []),
      ],
    })
  }

  for (const budgetItem of input.budgets) {
    if (budgetItem.month !== month) continue
    const spent = current
      .filter((transaction) => transaction.category === budgetItem.category)
      .reduce((total, transaction) => total + transaction.amount, 0)
    if (spent <= budgetItem.limit * 0.8) continue

    const over = spent - budgetItem.limit
    insights.push({
      type: 'budget',
      title:
        over > 0
          ? `Over budget: ${budgetItem.category}`
          : `Nearing budget: ${budgetItem.category}`,
      description:
        over > 0
          ? `You have spent ${money(spent)} of a ${money(budgetItem.limit)} ${budgetItem.category} budget, ${money(
              over
            )} over.`
          : `You have used ${Math.round((spent / budgetItem.limit) * 100)}% of your ${money(
              budgetItem.limit
            )} ${budgetItem.category} budget (${money(spent)} spent).`,
      severity: over > 0 ? 'alert' : 'warning',
      category: budgetItem.category,
      amount: spent,
      evidence: [
        {
          label: `${budgetItem.category} budget`,
          value: `${money(spent)} of ${money(budgetItem.limit)}`,
          href: expenseHref(budgetItem.category),
        },
        {
          label: 'Budget',
          value: `${budgetItem.month} · ${money(budgetItem.limit)}`,
          href: '/budgets',
        },
      ],
    })
  }

  return insights.slice(0, 10)
}

'use server'

import { auth } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import Link from 'next/link'
import { Lightbulb, AlertTriangle, CalendarClock } from 'lucide-react'
import { getExpenses } from '@/app/actions/expenses'
import { getBudgets } from '@/app/actions/budgets'
import { getIncome, getTotalIncome } from '@/app/actions/income'
import { generateInsights } from '@/app/actions/insights'
import { getCurrentMonth, formatLocalDate } from '@/lib/date-utils'
import { startOfMonth, subMonths } from 'date-fns'
import SummaryCards from '@/components/summary-cards'
import { db } from '@/lib/db'
import { expense, income, user } from '@/lib/db/schema'
import { eq, and, gte, lte } from 'drizzle-orm'
import { getUserId } from '@/lib/auth-utils'
import { formatMoney } from '@/lib/format'
import { getUpcomingBills } from '@/lib/ai/recurring-store'

export default async function DashboardPage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/login')

  const userId = await getUserId()
  const [currentUser] = await db
    .select({ currency: user.currency, onboardingCompleted: user.onboardingCompleted })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1)
  if (currentUser && !currentUser.onboardingCompleted) redirect('/onboarding')
  const currency = currentUser?.currency ?? 'INR'
  const fmt = (v: number) => formatMoney(v, currency)
  const currentMonth = getCurrentMonth()
  const monthStart = formatLocalDate(startOfMonth(new Date()))

  // Fetch data scoped to current month for totals, recent for transactions
  const expenses = await getExpenses({ startDate: monthStart })
  const budgets = await getBudgets(currentMonth)
  const incomes = await getIncome({ startDate: monthStart })
  const totalIncome = await getTotalIncome(currentMonth)
  const insights = await generateInsights()
  const { dueSoon } = await getUpcomingBills(userId, 30)

  // Calculate totals
  const totalExpenses = expenses.reduce((sum, exp) => sum + parseFloat(exp.amount), 0)
  const balance = totalIncome - totalExpenses

  // Get trend data for last 6 months for sparklines
  const trendData: number[] = []
  const incomeTrend: number[] = []
  const expenseTrend: number[] = []

  for (let i = 5; i >= 0; i--) {
    const monthDate = subMonths(new Date(), i)
    const m = formatLocalDate(monthDate).slice(0, 7)
    const mStart = `${m}-01`
    const mEnd = formatLocalDate(new Date(parseInt(m.split('-')[0]), parseInt(m.split('-')[1]), 0))

    const [monthExpenses, monthIncomes] = await Promise.all([
      db.select().from(expense).where(
        and(eq(expense.userId, userId), gte(expense.date, mStart), lte(expense.date, mEnd))
      ),
      db.select().from(income).where(
        and(eq(income.userId, userId), gte(income.date, mStart), lte(income.date, mEnd))
      ),
    ])

    const mIncome = monthIncomes.reduce((sum, i) => sum + parseFloat(i.amount), 0)
    const mExpense = monthExpenses.reduce((sum, e) => sum + parseFloat(e.amount), 0)
    incomeTrend.push(mIncome)
    expenseTrend.push(mExpense)
    trendData.push(mIncome - mExpense)
  }

  // Get recent transactions from fetched data
  const allTransactions = [
    ...expenses.slice(0, 5).map((e) => ({
      id: e.id,
      description: e.description || e.category,
      amount: -parseFloat(e.amount),
      category: e.category,
      date: e.date,
      type: 'expense' as const,
    })),
    ...incomes.slice(0, 5).map((i) => ({
      id: i.id,
      description: i.description || i.source,
      amount: parseFloat(i.amount),
      category: i.source,
      date: i.date,
      type: 'income' as const,
    })),
  ]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 10)

  function getBudgetStatus(spent: number, limit: number) {
    const percentage = (spent / limit) * 100
    if (percentage >= 100) return { status: 'danger', color: 'text-destructive', bgColor: 'bg-destructive/10' }
    if (percentage >= 80) return { status: 'warning', color: 'text-budget-warning', bgColor: 'bg-budget-warning/10' }
    return { status: 'success', color: 'text-budget-success', bgColor: 'bg-budget-success/10' }
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold">Welcome back, {session.user.name || 'User'}</h1>
        <p className="text-muted mt-2">Here&apos;s your financial summary for {currentMonth}</p>
      </div>

      {dueSoon.length > 0 && (
        <Link
          href="/recurring"
          className="card p-4 border-budget-warning/40 bg-budget-warning/10 flex items-start gap-3"
        >
          <CalendarClock className="w-5 h-5 mt-0.5 text-budget-warning shrink-0" />
          <div>
            <p className="font-medium">Bills due in the next 3 days</p>
            <p className="text-sm text-muted">
              {dueSoon
                .map((bill) => `${bill.merchantPattern} (${fmt(bill.averageAmount)})`)
                .join(' · ')}
            </p>
          </div>
        </Link>
      )}

      {/* Key Metrics */}
      <SummaryCards
        currency={currency}
        balance={balance}
        totalIncome={totalIncome}
        totalExpenses={totalExpenses}
        incomeTrend={incomeTrend}
        expenseTrend={expenseTrend}
      />

      {/* Budget Overview */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">Budget Overview</h2>
          <Link href="/budgets" className="text-primary hover:underline text-sm">
            View all
          </Link>
        </div>
        {budgets.length > 0 ? (
          <div className="space-y-3">
            {budgets.slice(0, 3).map((b) => {
              const spent = parseFloat(b.spent)
              const limit = parseFloat(b.limit)
              const percentage = Math.min((spent / limit) * 100, 100)
              const status = getBudgetStatus(spent, limit)

              return (
                <div key={b.id} className="card p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{b.category}</span>
                    <span className={`text-sm font-semibold ${status.color}`}>
                      {fmt(spent)} / {fmt(limit)}
                    </span>
                  </div>
                  <div className="w-full bg-border rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        percentage >= 100
                          ? 'bg-destructive'
                          : percentage >= 80
                            ? 'bg-budget-warning'
                            : 'bg-budget-success'
                      }`}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="card p-8 text-center text-muted">
            <p>No budgets set yet</p>
            <Link href="/budgets" className="text-primary hover:underline text-sm mt-2 inline-block">
              Create your first budget
            </Link>
          </div>
        )}
      </div>

      {/* Recent Transactions */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">Recent Transactions</h2>
          <Link href="/expenses" className="text-primary hover:underline text-sm">
            View all
          </Link>
        </div>
        {allTransactions.length > 0 ? (
          <div className="card divide-y divide-border">
            {allTransactions.map((transaction) => (
              <div key={transaction.id} className="p-4 flex items-center justify-between">
                <div>
                  <p className="font-medium">{transaction.description}</p>
                  <p className="text-sm text-muted">{transaction.category}</p>
                </div>
                <div className="text-right">
                  <p className={`font-semibold ${transaction.type === 'income' ? 'text-secondary' : 'text-foreground'}`}>
                    {transaction.type === 'income' ? '+' : '-'}{fmt(Math.abs(transaction.amount))}
                  </p>
                  <p className="text-xs text-muted">{transaction.date}</p>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="card p-8 text-center text-muted">
            <p>No transactions yet</p>
          </div>
        )}
      </div>

      {/* Insights Section */}
      {insights.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Lightbulb className="w-5 h-5 text-primary" />
            <h2 className="text-xl font-semibold">Insights</h2>
          </div>
          <div className="grid gap-4">
            {insights.map((insight, idx) => {
              const severityStyles = {
                info: 'bg-primary/10 border-primary/20',
                warning: 'bg-budget-warning/10 border-budget-warning/20',
                alert: 'bg-destructive/10 border-destructive/20',
              }
              const iconStyles = {
                info: 'text-primary',
                warning: 'text-budget-warning',
                alert: 'text-destructive',
              }

              return (
                <div key={idx} className={`card p-4 border ${severityStyles[insight.severity]} space-y-2`}>
                  <div className="flex items-start gap-3">
                    {insight.severity === 'alert' ? (
                      <AlertTriangle className={`w-5 h-5 ${iconStyles[insight.severity]} flex-shrink-0 mt-0.5`} />
                    ) : (
                      <Lightbulb className={`w-5 h-5 ${iconStyles[insight.severity]} flex-shrink-0 mt-0.5`} />
                    )}
                    <div className="flex-1">
                      <p className="font-semibold">{insight.title}</p>
                      <p className="text-sm text-muted">{insight.description}</p>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* CTA */}
      <div className="card p-6 bg-primary/10 border-primary/20 text-center space-y-4">
        <h3 className="text-lg font-semibold">Start tracking your finances</h3>
        <p className="text-sm text-muted max-w-sm mx-auto">
          Add your first expense or income to get started with FinTrack
        </p>
        <div className="flex gap-3 justify-center">
          <Link href="/expenses" className="btn-primary">
            Add Expense
          </Link>
          <Link href="/budgets" className="btn-secondary">
            Set Budget
          </Link>
        </div>
      </div>
    </div>
  )
}

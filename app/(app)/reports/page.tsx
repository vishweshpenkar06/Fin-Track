'use client'

import { useCurrency } from '@/components/currency-provider'
import { formatMoney } from '@/lib/format'

import { useState, useEffect, useRef } from 'react'
import { PieChart, Pie, Cell, LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import { Calendar } from 'lucide-react'
import { getSpendingByCategory, getSpendingOverTime, getIncomeVsExpense, getCategoryBreakdown } from '@/app/actions/reports'
import { CHART_COLORS_HEX, TOOLTIP_STYLE } from '@/lib/chart-colors'
import ErrorBanner from '@/components/error-banner'

interface CategoryBreakdownItem {
  category: string
  amount: number
  percentage: number
}

interface PieDataItem {
  name: string
  value: number
}

interface TrendDataItem {
  date: string
  spending: number
  income: number
}

interface IncomeExpenseBarItem {
  category: string
  income: number
  expenses: number
}

const COLORS = CHART_COLORS_HEX

export default function ReportsPage() {
  const currency = useCurrency()
  const fmt = (v: number) => formatMoney(v, currency)
  const [categoryData, setCategoryData] = useState<PieDataItem[]>([])
  const [trendData, setTrendData] = useState<TrendDataItem[]>([])
  const [incomeExpenseData, setIncomeExpenseData] = useState<IncomeExpenseBarItem[]>([])
  const [breakdown, setBreakdown] = useState<CategoryBreakdownItem[]>([])
  const [period, setPeriod] = useState<'month' | 'year'>('month')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const requestSeq = useRef(0)

  useEffect(() => {
    loadReports()
  }, [period])

  const loadReports = async () => {
    // Sprint 06: sequence guard — a slow earlier response must not overwrite
    // the period the user actually selected last.
    const seq = ++requestSeq.current
    try {
      setLoading(true)
      setError('')
      const [categoryRes, trendRes, incomeExpenseRes, breakdownRes] = await Promise.all([
        getSpendingByCategory(period),
        getSpendingOverTime(period),
        getIncomeVsExpense(period),
        getCategoryBreakdown(period),
      ])

      if (seq !== requestSeq.current) return
      setCategoryData(categoryRes.map(d => ({ name: d.category, value: d.amount })))

      // Group trend data by week if showing month, otherwise by month
      const groupedTrend = trendRes.reduce<TrendDataItem[]>((acc, item) => {
        const date = new Date(item.date)
        const key = period === 'month'
          ? `Week ${Math.ceil(date.getDate() / 7)}`
          : date.toLocaleString('default', { month: 'short' })

        const existing = acc.find((d) => d.date === key)
        if (existing) {
          existing.spending += item.amount
        } else {
          acc.push({ date: key, spending: item.amount, income: 0 })
        }
        return acc
      }, [])

      setTrendData(groupedTrend)
      setIncomeExpenseData(incomeExpenseRes.map(d => ({
        category: d.period,
        income: d.income,
        expenses: d.expense,
      })))
      setBreakdown(breakdownRes)
    } catch (err) {
      if (seq === requestSeq.current) {
        setError(err instanceof Error ? err.message : 'Failed to load reports.')
      }
      console.error('Failed to load reports:', err)
    } finally {
      if (seq === requestSeq.current) setLoading(false)
    }
  }

  const totalSpending = categoryData.reduce((sum, cat) => sum + cat.value, 0)
  const totalIncome = incomeExpenseData.length > 0 ? incomeExpenseData[0].income : 0

  const currentMonth = new Date().toLocaleString('default', { month: 'long', year: 'numeric' })

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onRetry={() => void loadReports()} />}
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Reports</h1>
          <p className="text-muted mt-1">Visualize your spending patterns</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex gap-2 bg-card border border-border rounded-lg p-1">
            <button
              onClick={() => setPeriod('month')}
              className={`px-4 py-2 rounded font-medium transition-colors ${
                period === 'month' ? 'bg-primary text-primary-foreground' : 'text-muted'
              }`}
            >
              Month
            </button>
            <button
              onClick={() => setPeriod('year')}
              className={`px-4 py-2 rounded font-medium transition-colors ${
                period === 'year' ? 'bg-primary text-primary-foreground' : 'text-muted'
              }`}
            >
              Year
            </button>
          </div>
          <div className="flex items-center gap-2 px-4 py-2 bg-card border border-border rounded-lg">
            <Calendar className="w-4 h-4 text-muted" />
            <span className="text-sm font-medium">{currentMonth}</span>
          </div>
        </div>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card p-6 space-y-2">
          <p className="text-muted text-sm">Total Income</p>
          <p className="text-3xl font-bold text-secondary">{fmt(totalIncome)}</p>
          <p className="text-muted text-xs">This {period}</p>
        </div>
        <div className="card p-6 space-y-2">
          <p className="text-muted text-sm">Total Spending</p>
          <p className="text-3xl font-bold text-destructive">{fmt(totalSpending)}</p>
          <p className="text-muted text-xs">
            {totalIncome > 0 ? `${((totalSpending / totalIncome) * 100).toFixed(1)}% of income` : 'No income recorded'}
          </p>
        </div>
        <div className="card p-6 space-y-2">
          <p className="text-muted text-sm">Saved</p>
          <p className="text-3xl font-bold text-secondary">{fmt(Math.max(0, totalIncome - totalSpending))}</p>
          <p className="text-muted text-xs">
            {totalIncome > 0 ? `${((1 - totalSpending / totalIncome) * 100).toFixed(1)}% savings rate` : 'No expenses yet'}
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      {loading ? (
        <div className="card p-12 text-center text-muted">Loading reports...</div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Spending by Category */}
            <div className="card p-6 space-y-4">
              <h2 className="text-xl font-bold">Spending by Category</h2>
              {categoryData.length > 0 ? (
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryData}
                        cx="50%"
                        cy="50%"
                        labelLine={false}
                        label={(entry) => `${entry.name} ${fmt(entry.value)}`}
                        outerRadius={100}
                        fill={COLORS[0]}
                        dataKey="value"
                      >
                        {categoryData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={TOOLTIP_STYLE}
                        formatter={(value) => formatMoney(value as number, currency)}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-80 flex items-center justify-center text-muted">No spending data</div>
              )}
            </div>

            {/* Spending Trend */}
            <div className="card p-6 space-y-4">
              <h2 className="text-xl font-bold">Spending Trend</h2>
              {trendData.length > 0 ? (
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trendData} margin={{ top: 5, right: 30, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="date" stroke="var(--muted)" style={{ fontSize: '12px' }} />
                      <YAxis stroke="var(--muted)" style={{ fontSize: '12px' }} />
                      <Tooltip
                        contentStyle={TOOLTIP_STYLE}
                        formatter={(value) => formatMoney(value as number, currency)}
                      />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="spending"
                        stroke="var(--destructive)"
                        strokeWidth={2}
                        dot={{ fill: 'var(--destructive)', r: 4 }}
                        activeDot={{ r: 6 }}
                        name="Spending"
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-80 flex items-center justify-center text-muted">No trend data</div>
              )}
            </div>
          </div>

          {/* Income vs Expenses */}
          <div className="card p-6 space-y-4">
            <h2 className="text-xl font-bold">Income vs Expenses</h2>
            {incomeExpenseData.length > 0 ? (
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={incomeExpenseData} margin={{ top: 20, right: 30, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="category" stroke="var(--muted)" style={{ fontSize: '12px' }} />
                    <YAxis stroke="var(--muted)" style={{ fontSize: '12px' }} />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      formatter={(value) => formatMoney(value as number, currency)}
                    />
                    <Legend />
                    <Bar dataKey="income" fill="var(--secondary)" name="Income" radius={[8, 8, 0, 0]} />
                    <Bar dataKey="expenses" fill="var(--destructive)" name="Expenses" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-80 flex items-center justify-center text-muted">No data available</div>
            )}
          </div>

          {/* Category Details */}
          <div className="card p-6 space-y-4">
            <h2 className="text-xl font-bold">Category Breakdown</h2>
            {breakdown.length > 0 ? (
              <div className="space-y-3">
                {breakdown.map((cat, idx) => (
                  <div key={cat.category} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: COLORS[idx % COLORS.length] }}
                        />
                        <span className="font-medium">{cat.category}</span>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold">{fmt(cat.amount)}</p>
                        <p className="text-muted text-xs">{cat.percentage}% of total</p>
                      </div>
                    </div>
                    <div className="w-full bg-input rounded-full h-2 overflow-hidden">
                      <div
                        className="h-full transition-all"
                        style={{
                          width: `${cat.percentage}%`,
                          backgroundColor: COLORS[idx % COLORS.length],
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center text-muted">No spending data available</div>
            )}
          </div>
        </>
      )}
    </div>
  )
}

'use client'

import { useCurrency } from '@/components/currency-provider'
import { formatMoney } from '@/lib/format'

import { useState, useEffect } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  Loader2,
  RefreshCw,
  Repeat,
  ScissorsLineDashed,
  Wallet,
} from 'lucide-react'
import {
  getRecurringData,
  markRecurringInactive,
  scanRecurring,
} from '@/app/actions/recurring'
import type { StoredRecurring } from '@/lib/ai/recurring-store'

function frequencyLabel(frequency: string): string {
  return frequency.charAt(0).toUpperCase() + frequency.slice(1)
}

function dueLabel(days: number): string {
  if (days < 0) return `${Math.abs(days)}d overdue`
  if (days === 0) return 'Due today'
  return `in ${days}d`
}

export default function RecurringPage() {
  const currency = useCurrency()
  const fmt = (v: number) => formatMoney(v, currency)
  const [series, setSeries] = useState<StoredRecurring[]>([])
  const [bills, setBills] = useState<StoredRecurring[]>([])
  const [monthlyTotal, setMonthlyTotal] = useState(0)
  const [dueSoon, setDueSoon] = useState<StoredRecurring[]>([])
  const [loading, setLoading] = useState(true)
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const load = async () => {
    try {
      setError('')
      const data = await getRecurringData()
      setSeries(data.series)
      setBills(data.bills)
      setMonthlyTotal(data.monthlyTotal)
      setDueSoon(data.dueSoon)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load recurring bills.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const handleScan = async () => {
    setScanning(true)
    setError('')
    setMessage('')
    try {
      const result = await scanRecurring()
      await load()
      setMessage(
        result.detected === 0
          ? 'No recurring patterns found yet. Need at least 3 similar transactions.'
          : `Found ${result.detected} recurring series.`
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scan failed.')
    } finally {
      setScanning(false)
    }
  }

  const handleDismiss = async (id: string) => {
    try {
      setError('')
      await markRecurringInactive(id)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not dismiss this series.')
    }
  }

  const cancelCandidates = series.filter(
    (item) =>
      (item.category === 'Entertainment' || item.category === 'Subscriptions') &&
      item.averageAmount >= 100
  )

  if (loading) {
    return (
      <div className="card p-12 text-center text-muted">
        <Loader2 className="w-8 h-8 mx-auto mb-4 animate-spin" />
        Loading recurring bills...
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Repeat className="w-8 h-8 text-primary" />
            Recurring bills
          </h1>
          <p className="text-muted mt-1">
            Subscriptions, rent, and bills detected from your transactions.
          </p>
        </div>
        <button
          onClick={handleScan}
          disabled={scanning}
          className="btn-primary inline-flex items-center gap-2 disabled:opacity-50"
        >
          {scanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          Scan transactions
        </button>
      </div>

      {error && (
        <div className="card p-4 border-destructive/30 bg-destructive/10 flex items-start gap-2 text-sm">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      {message && (
        <div className="card p-4 border-primary/30 bg-primary/10 text-sm">{message}</div>
      )}

      {dueSoon.length > 0 && (
        <div className="card p-4 border-budget-warning/40 bg-budget-warning/10 flex items-start gap-3">
          <CalendarClock className="w-5 h-5 mt-0.5 text-budget-warning shrink-0" />
          <div>
            <p className="font-medium">Due in the next 3 days</p>
            <p className="text-sm text-muted">
              {dueSoon
                .map((bill) => `${bill.merchantPattern} (${fmt(bill.averageAmount)})`)
                .join(' · ')}
            </p>
          </div>
        </div>
      )}

      <div className="grid sm:grid-cols-3 gap-4">
        <div className="card p-5">
          <div className="flex items-center gap-2 text-muted text-sm">
            <Wallet className="w-4 h-4" />
            Monthly recurring cost
          </div>
          <p className="text-2xl font-bold mt-2">{fmt(monthlyTotal)}</p>
          <p className="text-xs text-muted mt-1">
            {fmt(monthlyTotal * 12)} per year
          </p>
        </div>
        <div className="card p-5">
          <div className="flex items-center gap-2 text-muted text-sm">
            <CalendarClock className="w-4 h-4" />
            Upcoming (30 days)
          </div>
          <p className="text-2xl font-bold mt-2">{bills.length}</p>
          <p className="text-xs text-muted mt-1">{series.length} active series</p>
        </div>
        <div className="card p-5">
          <div className="flex items-center gap-2 text-muted text-sm">
            <ScissorsLineDashed className="w-4 h-4" />
            Review for cancellation
          </div>
          <p className="text-2xl font-bold mt-2">{cancelCandidates.length}</p>
          <p className="text-xs text-muted mt-1">Entertainment & subscription overlap</p>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="px-6 py-4 border-b border-border flex items-center justify-between">
          <h2 className="font-semibold">Upcoming bills</h2>
          <span className="text-xs text-muted">Next 30 days</span>
        </div>

        {bills.length === 0 ? (
          <div className="px-6 py-12 text-center text-muted">
            No upcoming bills detected. Import at least 3 months of statements, then scan.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-muted">
                <tr>
                  <th className="px-6 py-3 font-medium">Merchant</th>
                  <th className="px-6 py-3 font-medium">Category</th>
                  <th className="px-6 py-3 font-medium">Frequency</th>
                  <th className="px-6 py-3 font-medium">Next due</th>
                  <th className="px-6 py-3 font-medium text-right">Amount</th>
                  <th className="px-6 py-3 font-medium text-right">Confidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {bills.map((bill) => (
                  <tr key={bill.id} className="hover:bg-card/50 transition-colors">
                    <td className="px-6 py-4 font-medium">{bill.merchantPattern}</td>
                    <td className="px-6 py-4">
                      <span className="inline-block px-2.5 py-1 bg-primary/10 text-primary text-xs rounded-full">
                        {bill.category}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-muted">{frequencyLabel(bill.frequency)}</td>
                    <td className="px-6 py-4">
                      <span className={bill.dueSoon ? 'text-budget-warning font-medium' : 'text-muted'}>
                        {bill.nextExpectedDate} · {dueLabel(bill.daysUntil)}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right font-semibold">
                      {fmt(bill.averageAmount)}
                    </td>
                    <td className="px-6 py-4 text-right text-muted">{bill.confidence}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {cancelCandidates.length > 0 && (
        <div className="card p-5 space-y-3">
          <h2 className="font-semibold">Possible subscriptions to review</h2>
          <p className="text-sm text-muted">
            These renew automatically. Cancel ones you no longer use to save the monthly amount.
          </p>
          <ul className="space-y-2">
            {cancelCandidates.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3"
              >
                <div>
                  <p className="font-medium">{item.merchantPattern}</p>
                  <p className="text-xs text-muted">
                    {fmt(item.averageAmount)} / {item.frequency} · next {item.nextExpectedDate}
                  </p>
                </div>
                <button
                  onClick={() => handleDismiss(item.id)}
                  className="text-sm text-muted hover:text-destructive"
                >
                  Not a subscription? Hide
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

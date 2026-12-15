'use client'

import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CreditCard,
  Loader2,
  Sparkles,
} from 'lucide-react'
import { downgradeToFree, getBillingUsage, upgradeToPro } from '@/app/actions/billing'
import { PRO_PRICE_INR } from '@/lib/billing/limits'

interface Usage {
  plan: 'free' | 'pro'
  transactions: { used: number; limit: number; percent: number; remaining: number }
  accounts: { used: number; limit: number; percent: number; remaining: number }
  households: { used: number; limit: number; percent: number }
  import: { allowed: boolean }
}

function Meter({ label, used, limit, percent }: { label: string; used: number; limit: number; percent: number }) {
  const displayLimit = Number.isFinite(limit) ? limit.toLocaleString('en-IN') : 'Unlimited'

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-muted">
          {used.toLocaleString('en-IN')} / {displayLimit}
        </span>
      </div>
      <div className="h-2 rounded-full bg-input overflow-hidden">
        <div
          className={`h-full ${percent >= 90 ? 'bg-destructive' : percent >= 70 ? 'bg-budget-warning' : 'bg-primary'}`}
          style={{ width: `${Math.min(100, percent)}%` }}
        />
      </div>
    </div>
  )
}

export default function BillingPage() {
  const [usage, setUsage] = useState<Usage | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const load = async () => {
    const data = await getBillingUsage()
    setUsage(data as Usage)
  }

  useEffect(() => {
    void load().catch((err) => setError(err instanceof Error ? err.message : 'Could not load usage.'))
  }, [])

  const handleUpgrade = async () => {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await upgradeToPro(code)
      setCode('')
      await load()
      setMessage('Pro is active. Import, shared households, and encrypted backups are unlocked.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upgrade failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleDowngrade = async () => {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await downgradeToFree()
      await load()
      setMessage('Switched to Free. Pro features are now locked.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not switch plans.')
    } finally {
      setBusy(false)
    }
  }

  if (!usage) {
    // Error must render here: the banner below the early return is unreachable.
    if (error) {
      return (
        <div className="card p-6 border-destructive/30 bg-destructive/10 flex items-start gap-2 text-sm">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )
    }
    return (
      <div className="card p-12 text-center text-muted">
        <Loader2 className="w-8 h-8 mx-auto mb-4 animate-spin" />
        Loading billing...
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <CreditCard className="w-8 h-8 text-primary" />
          Billing & usage
        </h1>
        <p className="text-muted mt-1">Simple plans. No bank credentials, no data sales.</p>
      </div>

      {error && (
        <div className="card p-4 border-destructive/30 bg-destructive/10 flex items-start gap-2 text-sm">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {message && (
        <div className="card p-4 border-secondary/30 bg-secondary/10 flex items-start gap-2 text-sm">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      <div className="card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Current plan</h2>
            <p className="text-sm text-muted">
              {usage.plan === 'pro'
                ? `Pro · ₹${PRO_PRICE_INR.monthly}/month`
                : 'Free · ₹0/month'}
            </p>
          </div>
          <span
            className={`text-sm px-3 py-1 rounded-full font-medium ${
              usage.plan === 'pro'
                ? 'bg-primary/10 text-primary'
                : 'bg-input text-muted'
            }`}
          >
            {usage.plan === 'pro' ? 'Pro' : 'Free'}
          </span>
        </div>

        <div className="grid sm:grid-cols-3 gap-5">
          <Meter
            label="Transactions this month"
            used={usage.transactions.used}
            limit={usage.transactions.limit}
            percent={usage.transactions.percent}
          />
          <Meter
            label="Accounts (payment methods)"
            used={usage.accounts.used}
            limit={usage.accounts.limit}
            percent={usage.accounts.percent}
          />
          <Meter
            label="Households"
            used={usage.households.used}
            limit={usage.households.limit}
            percent={usage.households.percent}
          />
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="card p-6 space-y-4">
          <h2 className="text-xl font-semibold">Free</h2>
          <p className="text-3xl font-bold">₹0</p>
          <ul className="text-sm text-muted space-y-2">
            {['2 accounts', '100 transactions / month', 'Manual expenses & budgets', 'Local categorization rules'].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <Check className="w-4 h-4 mt-0.5 text-secondary shrink-0" /> {item}
              </li>
            ))}
          </ul>
          {usage.plan === 'pro' && (
            <button onClick={handleDowngrade} disabled={busy} className="btn-secondary disabled:opacity-50">
              Switch to Free
            </button>
          )}
        </div>

        <div className="card p-6 space-y-4 border-primary/40">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-primary" />
            <h2 className="text-xl font-semibold">Pro</h2>
          </div>
          <p className="text-3xl font-bold">
            ₹{PRO_PRICE_INR.monthly}
            <span className="text-sm font-normal text-muted"> / month</span>
          </p>
          <p className="text-sm text-muted">or ₹{PRO_PRICE_INR.yearly}/year</p>
          <ul className="text-sm text-muted space-y-2">
            {[
              'Unlimited accounts & transactions',
              'CSV / PDF bank import with dedupe',
              'Shared household budgets',
              'Encrypted backup & restore',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <Check className="w-4 h-4 mt-0.5 text-primary shrink-0" /> {item}
              </li>
            ))}
          </ul>

          {usage.plan === 'free' ? (
            <div className="space-y-3">
              <label htmlFor="upgrade-code" className="block text-sm font-medium">
                Pilot upgrade code
              </label>
              <input
                id="upgrade-code"
                type="text"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder="Enter code"
                className="w-full px-4 py-2 bg-input border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <button
                onClick={handleUpgrade}
                disabled={busy || !code.trim()}
                className="btn-primary w-full disabled:opacity-50"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Activate Pro
              </button>
              <p className="text-xs text-muted">
                During the pilot, activation uses a code instead of a payment gateway. In development,
                use <code>pilot</code>.
              </p>
            </div>
          ) : (
            <p className="text-sm text-secondary font-medium">Pro is active on this account.</p>
          )}
        </div>
      </div>
    </div>
  )
}

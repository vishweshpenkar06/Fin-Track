'use client'

import { useCurrency } from '@/components/currency-provider'
import { formatMoney, currencySymbol } from '@/lib/format'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  Home,
  Loader2,
  Plus,
  Users,
  Wallet,
} from 'lucide-react'
import {
  addHouseholdBudget,
  createHousehold,
  deleteHouseholdBudget,
  getHouseholdDetails,
  getHouseholds,
  joinHousehold,
  setExpenseHousehold,
  updateMemberWeight,
  type HouseholdDetails,
} from '@/app/actions/household'
import { getExpenses } from '@/app/actions/expenses'
import { getCurrentUser } from '@/app/actions/settings'
import { CATEGORIES, EXPENSE_CATEGORIES } from '@/lib/categories'
import { getCurrentMonth } from '@/lib/date-utils'
import type { Expense } from '@/lib/types'

const STORAGE_KEY = 'fintrack-active-household'

interface HouseholdOption {
  id: string
  name: string
  ownerId: string
  inviteCode: string
  role: string
}

export default function HouseholdPage() {
  const currency = useCurrency()
  const fmt = (v: number) => formatMoney(v, currency)
  const symbol = currencySymbol(currency)
  const [households, setHouseholds] = useState<HouseholdOption[]>([])
  const [activeId, setActiveId] = useState('')
  const [details, setDetails] = useState<HouseholdDetails | null>(null)
  const [myExpenses, setMyExpenses] = useState<Expense[]>([])
  const [month, setMonth] = useState(getCurrentMonth())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [createName, setCreateName] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [budgetForm, setBudgetForm] = useState({ category: 'Groceries', limit: '' })
  const [currentUserId, setCurrentUserId] = useState('')

  const refreshHouseholds = async (preferredId?: string) => {
    const rows = await getHouseholds()
    setHouseholds(rows)
    const stored = preferredId || localStorage.getItem(STORAGE_KEY)
    const next = rows.find((row) => row.id === stored)?.id ?? rows[0]?.id ?? ''
    setActiveId(next)
    if (next) localStorage.setItem(STORAGE_KEY, next)
    return next
  }

  const loadDetails = async (id: string, targetMonth = month) => {
    if (!id) {
      setDetails(null)
      return
    }
    const data = await getHouseholdDetails(id, targetMonth)
    setDetails(data)
  }

  useEffect(() => {
    const init = async () => {
      try {
        setError('')
        const params = new URLSearchParams(window.location.search)
        const invite = params.get('invite')

        // Sprint 06 Task 6.3: after joining, view the JOINED household — not
        // whatever the pre-join query/localStorage pointed at.
        let targetId = params.get('householdId') || undefined
        if (invite) {
          const joined = await joinHousehold(invite)
          window.history.replaceState({}, '', `/household?householdId=${joined.id}`)
          targetId = joined.id
        }

        const next = await refreshHouseholds(targetId)
        if (next) await loadDetails(next)
        setMyExpenses(await getExpenses())
        const me = await getCurrentUser()
        if (me?.id) setCurrentUserId(me.id)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load household.')
      } finally {
        setLoading(false)
      }
    }

    void init()
  }, [])

  useEffect(() => {
    if (!activeId) return
    loadDetails(activeId, month).catch((err) =>
      setError(err instanceof Error ? err.message : 'Could not load household.')
    )
  }, [activeId, month])

  // Sprint 06: header switcher pushes ?householdId= while already on this
  // page — react to it (custom event from the switcher + popstate fallback).
  useEffect(() => {
    const applyQuery = () => {
      const id = new URLSearchParams(window.location.search).get('householdId')
      if (id && id !== activeId) {
        setActiveId(id)
        localStorage.setItem(STORAGE_KEY, id)
      }
    }
    const onCustom = (event: Event) => {
      const id = (event as CustomEvent<string>).detail
      if (id) {
        setActiveId(id)
        localStorage.setItem(STORAGE_KEY, id)
      }
    }
    window.addEventListener('popstate', applyQuery)
    window.addEventListener('fintrack:household-switch', onCustom)
    return () => {
      window.removeEventListener('popstate', applyQuery)
      window.removeEventListener('fintrack:household-switch', onCustom)
    }
  }, [activeId])

  const handleCreate = async () => {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const created = await createHousehold(createName)
      setCreateName('')
      await refreshHouseholds(created.id)
      await loadDetails(created.id)
      setMessage('Household created. Share the invite link with your partner.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create household.')
    } finally {
      setBusy(false)
    }
  }

  const handleJoin = async () => {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const joined = await joinHousehold(joinCode)
      setJoinCode('')
      await refreshHouseholds(joined.id)
      await loadDetails(joined.id)
      setMessage('Joined household.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join household.')
    } finally {
      setBusy(false)
    }
  }

  const handleAddBudget = async () => {
    if (!details || !budgetForm.limit) return
    setBusy(true)
    setError('')
    try {
      await addHouseholdBudget({
        householdId: details.household.id,
        category: budgetForm.category,
        limit: parseFloat(budgetForm.limit),
        month,
      })
      setBudgetForm({ category: 'Groceries', limit: '' })
      await loadDetails(details.household.id, month)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save budget.')
    } finally {
      setBusy(false)
    }
  }

  const handleShare = async (expenseId: string, householdId: string | null) => {
    if (!details) return
    setBusy(true)
    try {
      await setExpenseHousehold(expenseId, householdId)
      await loadDetails(details.household.id, month)
      setMyExpenses(await getExpenses())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update expense.')
    } finally {
      setBusy(false)
    }
  }

  const copyInvite = async () => {
    if (!details) return
    const link = `${window.location.origin}/household?invite=${details.household.inviteCode}`
    await navigator.clipboard.writeText(link)
    setMessage('Invite link copied.')
  }

  const unsharedExpenses = myExpenses.filter((item) => !item.householdId).slice(0, 8)
  const totalBudget = details?.budgets.reduce((sum, budget) => sum + budget.limit, 0) ?? 0
  const totalSpent = details?.budgets.reduce((sum, budget) => sum + budget.spent, 0) ?? 0

  if (loading) {
    return (
      <div className="card p-12 text-center text-muted">
        <Loader2 className="w-8 h-8 mx-auto mb-4 animate-spin" />
        Loading household...
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Users className="w-8 h-8 text-primary" />
            Household
          </h1>
          <p className="text-muted mt-1">Shared budgets, expenses, and settlements.</p>
        </div>
        {details && (
          <input
            type="month"
            value={month}
            onChange={(event) => {
              // Sprint 06: clearing the month input must not fire NaN-range queries.
              if (event.target.value) setMonth(event.target.value)
            }}
            className="px-3 py-2 bg-input border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
            aria-label="Budget month"
          />
        )}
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

      {!details && (
        <div className="grid md:grid-cols-2 gap-4">
          <div className="card p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Home className="w-5 h-5 text-primary" />
              <h2 className="font-semibold">Create a household</h2>
            </div>
            <p className="text-sm text-muted">
              Shared households are a Pro feature. You can upgrade from the billing page.
            </p>
            <input
              type="text"
              value={createName}
              onChange={(event) => setCreateName(event.target.value)}
              placeholder="e.g. Home"
              className="w-full px-4 py-2 bg-input border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <button
              onClick={handleCreate}
              disabled={busy || !createName.trim()}
              className="btn-primary inline-flex items-center gap-2 disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              Create household
            </button>
            <Link href="/billing" className="text-sm text-primary inline-flex items-center gap-1">
              View Pro plans <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          <div className="card p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-primary" />
              <h2 className="font-semibold">Join with an invite</h2>
            </div>
            <p className="text-sm text-muted">
              Paste the invite code or open the link someone shared with you.
            </p>
            <input
              type="text"
              value={joinCode}
              onChange={(event) => setJoinCode(event.target.value)}
              placeholder="Invite code"
              className="w-full px-4 py-2 bg-input border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <button
              onClick={handleJoin}
              disabled={busy || !joinCode.trim()}
              className="btn-secondary disabled:opacity-50"
            >
              Join household
            </button>
          </div>

          {households.length > 0 && (
            <div className="card p-6 md:col-span-2">
              <h2 className="font-semibold mb-3">Your households</h2>
              <div className="flex flex-wrap gap-2">
                {households.map((household) => (
                  <button
                    key={household.id}
                    onClick={() => {
                      setActiveId(household.id)
                      localStorage.setItem(STORAGE_KEY, household.id)
                    }}
                    className="btn-secondary"
                  >
                    {household.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {details && (
        <>
          <div className="card p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold">{details.household.name}</h2>
              <p className="text-sm text-muted">
                {details.members.length} members · {details.household.inviteCode}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button onClick={copyInvite} className="btn-secondary inline-flex items-center gap-2">
                <Copy className="w-4 h-4" />
                Copy invite link
              </button>
              {households.length > 1 && (
                <select
                  value={activeId}
                  onChange={(event) => {
                    setActiveId(event.target.value)
                    localStorage.setItem(STORAGE_KEY, event.target.value)
                  }}
                  aria-label="Switch household"
                  className="px-3 py-2 bg-input border border-border rounded-lg"
                >
                  {households.map((household) => (
                    <option key={household.id} value={household.id}>
                      {household.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div className="card p-5">
              <div className="flex items-center gap-2 text-sm text-muted">
                <Wallet className="w-4 h-4" /> Household budget
              </div>
              <p className="text-2xl font-bold mt-2">{fmt(totalBudget)}</p>
            </div>
            <div className="card p-5">
              <div className="flex items-center gap-2 text-sm text-muted">
                <Wallet className="w-4 h-4" /> Shared spend
              </div>
              <p className="text-2xl font-bold mt-2">{fmt(totalSpent)}</p>
            </div>
            <div className="card p-5">
              <div className="flex items-center gap-2 text-sm text-muted">
                <Users className="w-4 h-4" /> Shared transactions
              </div>
              <p className="text-2xl font-bold mt-2">{details.expenses.length}</p>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="card p-5 space-y-4">
              <h2 className="font-semibold">Members & split weights</h2>
              <ul className="space-y-3">
                {details.members.map((member) => (
                  <li key={member.userId} className="flex items-center justify-between gap-3">
                    <div>
                      <p className="font-medium">{member.name}</p>
                      <p className="text-xs text-muted">
                        {member.email} · {member.role}
                      </p>
                    </div>
                    <label className="flex items-center gap-2 text-sm text-muted">
                      Weight
                      {details.household.ownerId === currentUserId ? (
                      <input
                        type="number"
                        min="0"
                        max="10"
                        step="0.5"
                        defaultValue={member.shareWeight}
                        onBlur={(event) => {
                          const weight = parseFloat(event.target.value)
                          if (!Number.isFinite(weight) || weight === member.shareWeight) {
                            event.target.value = String(member.shareWeight)
                            return
                          }
                          updateMemberWeight({
                            householdId: details.household.id,
                            userId: member.userId,
                            weight,
                          })
                            .then(() => loadDetails(details.household.id, month))
                            .catch((err) => {
                              // Reset the uncontrolled input to the saved value.
                              event.target.value = String(member.shareWeight)
                              setError(err instanceof Error ? err.message : 'Could not update weight.')
                            })
                        }}
                        className="w-16 px-2 py-1 bg-input border border-border rounded-lg"
                      />
                      ) : (
                        <span>{member.shareWeight}</span>
                      )}
                    </label>
                  </li>
                ))}
              </ul>
            </div>

            <div className="card p-5 space-y-4">
              <h2 className="font-semibold">Settlement — {month}</h2>
              <ul className="space-y-2 text-sm">
                {details.settlement.balances.map((balance) => (
                  <li key={balance.userId} className="flex items-center justify-between">
                    <span>{balance.name}</span>
                    <span className={balance.balance >= 0 ? 'text-secondary' : 'text-destructive'}>
                      {balance.balance >= 0 ? '+' : '-'}{fmt(Math.abs(balance.balance))}
                    </span>
                  </li>
                ))}
              </ul>
              {details.settlement.transfers.length === 0 ? (
                <p className="text-sm text-muted">All settled up for shared expenses.</p>
              ) : (
                <div className="space-y-2">
                  {details.settlement.transfers.map((transfer) => (
                    <p key={`${transfer.fromUserId}-${transfer.toUserId}`} className="text-sm">
                      <span className="font-medium">{transfer.fromName}</span> owes{' '}
                      <span className="font-medium">{transfer.toName}</span>{' '}
                      <span className="text-primary font-semibold">{fmt(transfer.amount)}</span>
                    </p>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="card p-5 space-y-4">
            <h2 className="font-semibold">Household budgets</h2>
            <div className="grid sm:grid-cols-3 gap-3">
              <select
                value={budgetForm.category}
                onChange={(event) => setBudgetForm({ ...budgetForm, category: event.target.value })}
                aria-label="Budget category"
                className="px-3 py-2 bg-input border border-border rounded-lg"
              >
                {CATEGORIES.filter((category) => category !== 'Income').map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min="0"
                step="0.01"
                value={budgetForm.limit}
                onChange={(event) => setBudgetForm({ ...budgetForm, limit: event.target.value })}
                placeholder={`Monthly limit (${symbol})`}
                aria-label="Budget limit"
                className="px-3 py-2 bg-input border border-border rounded-lg"
              />
              <button
                onClick={handleAddBudget}
                disabled={busy || !budgetForm.limit}
                className="btn-primary disabled:opacity-50"
              >
                Set budget
              </button>
            </div>

            {details.budgets.length === 0 ? (
              <p className="text-sm text-muted">No household budgets for {month} yet.</p>
            ) : (
              <ul className="space-y-3">
                {details.budgets.map((budget) => {
                  const percent = budget.limit > 0 ? (budget.spent / budget.limit) * 100 : 0
                  return (
                    <li key={budget.id} className="space-y-1">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium">{budget.category}</span>
                        <span className="text-muted">
                          {fmt(budget.spent)} / {fmt(budget.limit)}
                        </span>
                        <button
                          onClick={() =>
                            deleteHouseholdBudget(budget.id)
                              .then(() => loadDetails(details.household.id, month))
                              .catch((err) =>
                                setError(err instanceof Error ? err.message : 'Could not delete.')
                              )
                          }
                          className="text-xs text-muted hover:text-destructive"
                        >
                          Remove
                        </button>
                      </div>
                      <div className="h-2 rounded-full bg-input overflow-hidden">
                        <div
                          className={`h-full ${percent >= 100 ? 'bg-destructive' : percent >= 80 ? 'bg-budget-warning' : 'bg-secondary'}`}
                          style={{ width: `${Math.min(100, percent)}%` }}
                        />
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="card p-5 space-y-3">
              <h2 className="font-semibold">Shared expenses — {month}</h2>
              {details.expenses.length === 0 ? (
                <p className="text-sm text-muted">Share an expense below to start splitting.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {details.expenses.slice(0, 10).map((item) => (
                    <li key={item.id} className="py-2 flex items-start justify-between gap-3">
                      <div>
                        <p className="font-medium text-sm">{item.description}</p>
                        <p className="text-xs text-muted">
                          {item.userName} · {item.date} · {item.category}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-sm">{fmt(item.amount)}</p>
                        <button
                          onClick={() => handleShare(item.id, null)}
                          className="text-xs text-muted hover:text-destructive"
                        >
                          Unshare
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="card p-5 space-y-3">
              <h2 className="font-semibold">Your recent expenses</h2>
              {unsharedExpenses.length === 0 ? (
                <p className="text-sm text-muted">No unshared expenses available.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {unsharedExpenses.map((item) => (
                    <li key={item.id} className="py-2 flex items-start justify-between gap-3">
                      <div>
                        <p className="font-medium text-sm">{item.description || item.category}</p>
                        <p className="text-xs text-muted">
                          {item.date} · {item.category}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-sm">{fmt(parseFloat(item.amount))}</p>
                        <button
                          onClick={() => handleShare(item.id, details.household.id)}
                          disabled={busy}
                          className="text-xs text-primary hover:underline disabled:opacity-50"
                        >
                          Share
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <p className="text-xs text-muted">
            Budget categories: {EXPENSE_CATEGORIES.length} expense categories available. Shared expenses
            are split by member weight; equal weights mean an equal split.
          </p>
        </>
      )}
    </div>
  )
}

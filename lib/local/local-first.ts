'use client'

import type { Budget, Expense } from '@/lib/types'
import { pushLocalMutations } from '@/app/actions/local-sync'
import { incomingWins } from './conflict'
import {
  getLocalDb,
  type LocalBudgetRecord,
  type LocalExpenseRecord,
  type SyncQueueItem,
} from './db'

export function isLocalFirstEnabled(): boolean {
  if (process.env.NEXT_PUBLIC_LOCAL_FIRST === 'true') return true
  if (typeof window === 'undefined') return false
  return localStorage.getItem('fintrack-local-first') === '1'
}

export function setLocalFirstEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return
  localStorage.setItem('fintrack-local-first', enabled ? '1' : '0')
}

function toExpense(record: LocalExpenseRecord): Expense {
  return {
    id: record.id,
    userId: 'local',
    householdId: null,
    amount: record.amount,
    category: record.category,
    description: record.description,
    date: record.date,
    paymentMethod: record.paymentMethod,
    receipt: null,
    createdAt: new Date(record.createdAt),
    updatedAt: new Date(record.updatedAt),
  }
}

function toBudget(record: LocalBudgetRecord, spent: number): Budget {
  return {
    id: record.id,
    userId: 'local',
    category: record.category,
    limit: record.limit,
    spent: spent.toFixed(2),
    month: record.month,
    alerts: record.alerts,
    createdAt: new Date(record.createdAt),
    updatedAt: new Date(record.updatedAt),
  }
}

async function pendingIds(): Promise<Set<string>> {
  const db = getLocalDb()
  if (!db) return new Set()
  const items = await db.syncQueue.toArray()
  return new Set(items.map((item) => `${item.entity}:${item.recordId}`))
}

export async function hydrateExpenses(remote: Expense[]): Promise<void> {
  const db = getLocalDb()
  if (!db) return
  const pending = await pendingIds()
  const remoteIds = new Set(remote.map((item) => item.id))

  await db.transaction('rw', db.expenses, async () => {
    for (const item of remote) {
      if (pending.has(`expense:${item.id}`)) continue
      const existing = await db.expenses.get(item.id)
      if (!existing || incomingWins(item.updatedAt.getTime(), existing.updatedAt)) {
        await db.expenses.put({
          id: item.id,
          amount: item.amount,
          category: item.category,
          description: item.description ?? '',
          date: item.date,
          paymentMethod: item.paymentMethod ?? 'cash',
          createdAt: item.createdAt.getTime(),
          updatedAt: item.updatedAt.getTime(),
        })
      }
    }

    const locals = await db.expenses.toArray()
    const stale = locals
      .filter((item) => !remoteIds.has(item.id) && !pending.has(`expense:${item.id}`))
      .map((item) => item.id)
    if (stale.length > 0) await db.expenses.bulkDelete(stale)
  })
}

export async function hydrateBudgets(remote: Budget[]): Promise<void> {
  const db = getLocalDb()
  if (!db) return
  const pending = await pendingIds()
  const remoteIds = new Set(remote.map((item) => item.id))

  await db.transaction('rw', db.budgets, async () => {
    for (const item of remote) {
      if (pending.has(`budget:${item.id}`)) continue
      const existing = await db.budgets.get(item.id)
      if (!existing || incomingWins(item.updatedAt.getTime(), existing.updatedAt)) {
        await db.budgets.put({
          id: item.id,
          category: item.category,
          limit: item.limit,
          month: item.month,
          alerts: item.alerts ?? true,
          createdAt: item.createdAt.getTime(),
          updatedAt: item.updatedAt.getTime(),
        })
      }
    }

    const locals = await db.budgets.toArray()
    const stale = locals
      .filter((item) => !remoteIds.has(item.id) && !pending.has(`budget:${item.id}`))
      .map((item) => item.id)
    if (stale.length > 0) await db.budgets.bulkDelete(stale)
  })
}

export async function listLocalExpenses(): Promise<Expense[]> {
  const db = getLocalDb()
  if (!db) return []
  const rows = await db.expenses.orderBy('date').reverse().toArray()
  return rows.map(toExpense)
}

export async function listLocalBudgets(month: string): Promise<Budget[]> {
  const db = getLocalDb()
  if (!db) return []

  const [rows, expenses] = await Promise.all([
    db.budgets.where('month').equals(month).toArray(),
    db.expenses.where('date').startsWith(month).toArray(),
  ])

  const spentByCategory = new Map<string, number>()
  for (const expense of expenses) {
    spentByCategory.set(
      expense.category,
      (spentByCategory.get(expense.category) ?? 0) + parseFloat(expense.amount)
    )
  }

  return rows
    .map((row) => toBudget(row, spentByCategory.get(row.category) ?? 0))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
}

async function enqueue(item: Omit<SyncQueueItem, 'id'>): Promise<void> {
  const db = getLocalDb()
  if (!db) throw new Error('Local database is unavailable')
  await db.syncQueue.add(item)
}

export async function saveLocalExpense(input: {
  id?: string
  amount: number
  category: string
  description: string
  date: string
  paymentMethod?: string
}): Promise<string> {
  const db = getLocalDb()
  if (!db) throw new Error('Local database is unavailable')

  const id = input.id ?? crypto.randomUUID()
  const existing = input.id ? await db.expenses.get(input.id) : undefined
  const now = Date.now()

  const record: LocalExpenseRecord = {
    id,
    amount: input.amount.toFixed(2),
    category: input.category,
    description: input.description,
    date: input.date,
    paymentMethod: input.paymentMethod ?? existing?.paymentMethod ?? 'cash',
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  }

  await db.expenses.put(record)
  await enqueue({
    entity: 'expense',
    operation: 'upsert',
    recordId: id,
    payload: {
      id,
      amount: record.amount,
      category: record.category,
      description: record.description,
      date: record.date,
      paymentMethod: record.paymentMethod,
    },
    updatedAt: now,
  })

  return id
}

export async function deleteLocalExpense(id: string): Promise<void> {
  const db = getLocalDb()
  if (!db) throw new Error('Local database is unavailable')

  await db.expenses.delete(id)
  await enqueue({
    entity: 'expense',
    operation: 'delete',
    recordId: id,
    payload: { id },
    updatedAt: Date.now(),
  })
}

export async function saveLocalBudget(input: {
  id?: string
  category: string
  limit: number
  month: string
  alerts?: boolean
}): Promise<string> {
  const db = getLocalDb()
  if (!db) throw new Error('Local database is unavailable')

  const id = input.id ?? crypto.randomUUID()
  const existing = input.id ? await db.budgets.get(input.id) : undefined
  const now = Date.now()

  const record: LocalBudgetRecord = {
    id,
    category: input.category,
    limit: input.limit.toFixed(2),
    month: existing?.month ?? input.month,
    alerts: input.alerts ?? existing?.alerts ?? true,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  }

  await db.budgets.put(record)
  await enqueue({
    entity: 'budget',
    operation: 'upsert',
    recordId: id,
    payload: {
      id,
      category: record.category,
      limit: record.limit,
      month: record.month,
      alerts: record.alerts,
    },
    updatedAt: now,
  })

  return id
}

export async function deleteLocalBudget(id: string): Promise<void> {
  const db = getLocalDb()
  if (!db) throw new Error('Local database is unavailable')

  await db.budgets.delete(id)
  await enqueue({
    entity: 'budget',
    operation: 'delete',
    recordId: id,
    payload: { id },
    updatedAt: Date.now(),
  })
}

export async function flushLocalQueue(): Promise<{ processed: number; skipped: number }> {
  const db = getLocalDb()
  if (!db || typeof navigator === 'undefined' || !navigator.onLine) {
    return { processed: 0, skipped: 0 }
  }

  const items = await db.syncQueue.orderBy('updatedAt').toArray()
  if (items.length === 0) return { processed: 0, skipped: 0 }

  let processed = 0
  let skipped = 0
  try {
    // Chunk to the server's 500-item batch cap — one oversized call would
    // fail wholesale on every retry and wedge the queue forever. Only
    // delete entries the server reports as applied; skipped entries stay
    // queued for the next flush instead of vanishing silently.
    for (let i = 0; i < items.length; i += 500) {
      const batch = items.slice(i, i + 500)
      const result = await pushLocalMutations(
        batch.map(({ entity, operation, recordId, payload, updatedAt }) => ({
          entity,
          operation,
          recordId,
          payload,
          updatedAt,
        }))
      )

      const appliedIds = batch
        .filter((_, index) => result.results?.[index])
        .map((item) => item.id!)
        .filter(Boolean)
      await db.syncQueue.bulkDelete(appliedIds)
      processed += appliedIds.length
      skipped += result.skipped
    }
    return { processed, skipped }
  } catch (error) {
    console.error('Local sync failed:', error)
    return { processed, skipped: items.length - processed }
  }
}

export async function clearLocalData(): Promise<void> {
  const db = getLocalDb()
  if (!db) return
  await Promise.all([
    db.expenses.clear(),
    db.budgets.clear(),
    db.income.clear(),
    db.goals.clear(),
    db.categories.clear(),
    db.syncQueue.clear(),
  ])
}

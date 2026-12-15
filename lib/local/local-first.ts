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

export const DEAD_LETTER_THRESHOLD = 5

export interface LastSyncStatus {
  at: number
  processed: number
  skipped: number
  deadLettered: number
  message: string | null
}

let lastSyncStatus: LastSyncStatus | null = null

export function getLastSyncStatus(): LastSyncStatus | null {
  return lastSyncStatus
}

/**
 * Enqueue inside the caller's transaction (Sprint 04 Task 4.2): record write
 * and queue entry commit or roll back together, so a tab kill can no longer
 * strand a local-only record. Coalesces: a newer upsert replaces queued
 * upserts for the same record; a delete supersedes queued upserts.
 * Must be called from within db.transaction('rw', ..., db.syncQueue, ...).
 */
async function enqueueInTx(
  db: NonNullable<ReturnType<typeof getLocalDb>>,
  item: Omit<SyncQueueItem, 'id'>
): Promise<void> {
  const sameRecord = db.syncQueue.where('recordId').equals(item.recordId)
  if (item.operation === 'delete') {
    await sameRecord.filter((q) => q.entity === item.entity && q.operation === 'upsert').delete()
  } else {
    await sameRecord
      .filter((q) => q.entity === item.entity && q.operation === 'upsert' && !q.deadLetter)
      .delete()
  }
  await db.syncQueue.add({ ...item, attempts: 0 })
}

async function enqueue(item: Omit<SyncQueueItem, 'id'>): Promise<void> {
  const db = getLocalDb()
  if (!db) throw new Error('Local database is unavailable')
  await db.transaction('rw', db.syncQueue, async () => {
    await enqueueInTx(db, item)
  })
}
void enqueue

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

  await db.transaction('rw', db.expenses, db.syncQueue, async () => {
    await db.expenses.put(record)
    await enqueueInTx(db, {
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
  })

  return id
}

export async function deleteLocalExpense(id: string): Promise<void> {
  const db = getLocalDb()
  if (!db) throw new Error('Local database is unavailable')

  await db.transaction('rw', db.expenses, db.syncQueue, async () => {
    await db.expenses.delete(id)
    await enqueueInTx(db, {
      entity: 'expense',
      operation: 'delete',
      recordId: id,
      payload: { id },
      updatedAt: Date.now(),
    })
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

  await db.transaction('rw', db.budgets, db.syncQueue, async () => {
    await db.budgets.put(record)
    await enqueueInTx(db, {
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
  })

  return id
}

export async function deleteLocalBudget(id: string): Promise<void> {
  const db = getLocalDb()
  if (!db) throw new Error('Local database is unavailable')

  await db.transaction('rw', db.budgets, db.syncQueue, async () => {
    await db.budgets.delete(id)
    await enqueueInTx(db, {
      entity: 'budget',
      operation: 'delete',
      recordId: id,
      payload: { id },
      updatedAt: Date.now(),
    })
  })
}

export async function flushLocalQueue(): Promise<{
  processed: number
  skipped: number
  deadLettered: number
}> {
  const db = getLocalDb()
  const done = { processed: 0, skipped: 0, deadLettered: 0 }
  if (!db || typeof navigator === 'undefined' || !navigator.onLine) {
    return done
  }

  const all = await db.syncQueue.orderBy('updatedAt').toArray()
  const items = all.filter((item) => !item.deadLetter)
  if (items.length === 0) {
    lastSyncStatus = { at: Date.now(), ...done, message: null }
    return done
  }

  let firstReason: string | null = null
  try {
    // Chunk to the server's 500-item batch cap — one oversized call would
    // fail wholesale on every retry and wedge the queue forever. Only
    // delete entries the server reports as applied; skipped entries stay
    // queued with an incremented attempt counter (Sprint 04 Task 4.3).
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

      const appliedIds: number[] = []
      const retryUpdates: Array<{ id: number; attempts: number; deadLetter: boolean }> = []
      batch.forEach((item, index) => {
        if (result.results?.[index]) {
          appliedIds.push(item.id!)
        } else {
          if (!firstReason && result.reasons?.[index]) firstReason = result.reasons[index]
          const attempts = (item.attempts ?? 0) + 1
          retryUpdates.push({
            id: item.id!,
            attempts,
            deadLetter: attempts >= DEAD_LETTER_THRESHOLD,
          })
        }
      })
      if (appliedIds.length > 0) await db.syncQueue.bulkDelete(appliedIds)
      for (const update of retryUpdates) {
        if (update.deadLetter) done.deadLettered++
        await db.syncQueue.update(update.id, {
          attempts: update.attempts,
          deadLetter: update.deadLetter,
        })
      }
      done.processed += appliedIds.length
      done.skipped += batch.length - appliedIds.length
    }
    lastSyncStatus = {
      at: Date.now(),
      ...done,
      message:
        done.deadLettered > 0
          ? `${done.deadLettered} change(s) could not sync and were set aside — review in Privacy.`
          : done.skipped > 0
            ? (firstReason ?? 'Some changes could not sync yet.')
            : null,
    }
    return done
  } catch (error) {
    console.error('Local sync failed:', error)
    const result = { processed: done.processed, skipped: items.length - done.processed, deadLettered: done.deadLettered }
    lastSyncStatus = {
      at: Date.now(),
      ...result,
      message: error instanceof Error ? error.message : 'Sync failed',
    }
    return result
  }
}

export async function countDeadLetterItems(): Promise<number> {
  const db = getLocalDb()
  if (!db) return 0
  const items = await db.syncQueue.toArray()
  return items.filter((item) => item.deadLetter).length
}

/** Discard dead-lettered (permanently failing) queue entries after user review. */
export async function discardDeadLetterItems(): Promise<number> {
  const db = getLocalDb()
  if (!db) return 0
  const items = await db.syncQueue.toArray()
  const dead = items.filter((item) => item.deadLetter)
  if (dead.length > 0) await db.syncQueue.bulkDelete(dead.map((i) => i.id!).filter(Boolean))
  return dead.length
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

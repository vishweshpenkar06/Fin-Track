import Dexie, { type Table } from 'dexie'

export interface LocalExpenseRecord {
  id: string
  amount: string
  category: string
  description: string
  date: string
  paymentMethod: string
  createdAt: number
  updatedAt: number
}

export interface LocalBudgetRecord {
  id: string
  category: string
  limit: string
  month: string
  alerts: boolean
  createdAt: number
  updatedAt: number
}

export interface LocalIncomeRecord {
  id: string
  amount: string
  source: string
  date: string
  description: string
  createdAt: number
  updatedAt: number
}

export interface LocalGoalRecord {
  id: string
  name: string
  targetAmount: string
  currentAmount: string
  deadline: string | null
  createdAt: number
  updatedAt: number
}

export interface LocalCategoryRecord {
  id: string
  name: string
}

export type SyncEntity = 'expense' | 'budget'

export interface SyncQueueItem {
  id?: number
  entity: SyncEntity
  operation: 'upsert' | 'delete'
  recordId: string
  payload: Record<string, unknown>
  updatedAt: number
  /** Failed flush attempts (Sprint 04); dead-lettered at the threshold. */
  attempts?: number
  /** True once attempts hit the threshold: excluded from flush until user discards. */
  deadLetter?: boolean
}

class FinTrackDatabase extends Dexie {
  expenses!: Table<LocalExpenseRecord, string>
  budgets!: Table<LocalBudgetRecord, string>
  income!: Table<LocalIncomeRecord, string>
  goals!: Table<LocalGoalRecord, string>
  categories!: Table<LocalCategoryRecord, string>
  syncQueue!: Table<SyncQueueItem, number>

  constructor() {
    super('fintrack-local')
    this.version(1).stores({
      expenses: 'id, date, category, updatedAt',
      budgets: 'id, month, category, updatedAt',
      income: 'id, date, updatedAt',
      goals: 'id, updatedAt',
      categories: 'id, name',
      syncQueue: '++id, entity, recordId, updatedAt',
    })
  }
}

let instance: FinTrackDatabase | null = null

export function getLocalDb(): FinTrackDatabase | null {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') return null
  if (!instance) instance = new FinTrackDatabase()
  return instance
}

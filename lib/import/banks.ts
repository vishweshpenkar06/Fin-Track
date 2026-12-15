import type { BankTemplate, ColumnMapping } from './types'

export const BANK_TEMPLATES: BankTemplate[] = [
  {
    id: 'hdfc',
    name: 'HDFC Bank',
    columns: {
      date: ['date'],
      description: ['narration', 'description', 'particulars'],
      debit: ['withdrawal amt', 'withdrawal amount', 'withdrawal'],
      credit: ['deposit amt', 'deposit amount', 'deposit'],
      balance: ['closing balance', 'balance'],
    },
  },
  {
    id: 'icici',
    name: 'ICICI Bank',
    columns: {
      date: ['transaction date', 'value date'],
      description: ['transaction remarks', 'remarks'],
      debit: ['withdrawal amount', 'withdrawal amt', 'debit'],
      credit: ['deposit amount', 'deposit amt', 'credit'],
      balance: ['balance inr', 'balance'],
    },
  },
  {
    id: 'sbi',
    name: 'State Bank of India',
    columns: {
      date: ['txn date', 'transaction date', 'value date', 'date'],
      description: ['description', 'narration', 'particulars'],
      debit: ['debit', 'withdrawal'],
      credit: ['credit', 'deposit'],
      balance: ['balance'],
    },
  },
  {
    id: 'axis',
    name: 'Axis Bank',
    columns: {
      date: ['tran date', 'transaction date', 'date'],
      description: ['particulars', 'narration', 'description'],
      debit: ['dr', 'debit', 'withdrawal'],
      credit: ['cr', 'credit', 'deposit'],
      balance: ['bal', 'balance'],
    },
  },
]

const GENERIC_COLUMNS: BankTemplate['columns'] = {
  date: ['date', 'txn date', 'transaction date', 'value date', 'tran date'],
  description: ['description', 'narration', 'particulars', 'remarks', 'details', 'transaction remarks'],
  debit: ['debit', 'withdrawal', 'withdrawal amt', 'dr'],
  credit: ['credit', 'deposit', 'deposit amt', 'cr'],
  amount: ['amount', 'transaction amount', 'amt'],
  balance: ['balance', 'closing balance', 'bal'],
}

export function normalizeHeader(header: string): string {
  return header
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(inr|rs|in rupees)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function findColumn(headers: string[], candidates: string[]): string | undefined {
  const normalized = headers.map((header) => ({ header, key: normalizeHeader(header) }))

  for (const candidate of candidates) {
    const exact = normalized.find((entry) => entry.key === normalizeHeader(candidate))
    if (exact) return exact.header
  }

  for (const candidate of candidates) {
    const normalizedCandidate = normalizeHeader(candidate)
    if (normalizedCandidate.length < 3) continue
    const partial = normalized.find((entry) => entry.key.includes(normalizedCandidate))
    if (partial) return partial.header
  }

  return undefined
}

function mapColumns(
  headers: string[],
  columns: BankTemplate['columns']
): ColumnMapping | null {
  const date = findColumn(headers, columns.date)
  const description = findColumn(headers, columns.description)
  if (!date || !description) return null

  const debit = columns.debit ? findColumn(headers, columns.debit) : undefined
  const credit = columns.credit ? findColumn(headers, columns.credit) : undefined
  const amount = columns.amount ? findColumn(headers, columns.amount) : undefined
  const balance = columns.balance ? findColumn(headers, columns.balance) : undefined

  if (!debit && !credit && !amount) return null

  return { date, description, debit, credit, amount, balance }
}

export function detectBankTemplate(headers: string[]): {
  template: BankTemplate
  mapping: ColumnMapping
} | null {
  for (const template of BANK_TEMPLATES) {
    const mapping = mapColumns(headers, template.columns)
    if (mapping) return { template, mapping }
  }
  return null
}

export function detectGenericMapping(headers: string[]): ColumnMapping | null {
  return mapColumns(headers, GENERIC_COLUMNS)
}

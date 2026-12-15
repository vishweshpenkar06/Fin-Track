export type TransactionType = 'expense' | 'income'

export interface CsvTable {
  headers: string[]
  rows: string[][]
  delimiter: string
}

export interface ColumnMapping {
  date: string
  description: string
  debit?: string
  credit?: string
  amount?: string
  balance?: string
}

export interface BankTemplate {
  id: string
  name: string
  columns: {
    date: string[]
    description: string[]
    debit?: string[]
    credit?: string[]
    amount?: string[]
    balance?: string[]
  }
}

export interface NormalizedTransaction {
  date: string
  description: string
  amount: number
  type: TransactionType
  balance?: number
  raw: Record<string, string>
}

export interface ImportError {
  row: number
  message: string
}

export interface PreviewResult {
  headers: string[]
  rows: Record<string, string>[]
  totalRows: number
  mapping: ColumnMapping | null
  templateId: string | null
  templateName: string | null
  errors: ImportError[]
}

export interface ImportResult {
  imported: number
  skipped: number
  ignored: number
  errors: ImportError[]
  expenseIds: string[]
  incomeIds: string[]
}

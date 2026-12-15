export type TransactionType = 'expense' | 'income'

export interface CsvTable {
  headers: string[]
  rows: string[][]
  delimiter: string
}

export interface ColumnMapping {
  /** Numeric date interpretation; default DMY (Indian banks). Sprint 03. */
  dateOrder?: 'DMY' | 'MDY'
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

export interface PreviewTotals {
  validRows: number
  errorRows: number
  debitTotal: number
  creditTotal: number
}

export interface PreviewResult {
  headers: string[]
  rows: Record<string, string>[]
  totalRows: number
  mapping: ColumnMapping | null
  templateId: string | null
  templateName: string | null
  errors: ImportError[]
  /** Sprint 03: parsed totals over ALL rows (not just the preview sample). */
  totals?: PreviewTotals
  /** Sprint 03: inferred from sample dates; a suggestion only, never auto-applied. */
  suggestedDateOrder?: 'DMY' | 'MDY' | null
}

export interface ImportTotals {
  expenseTotal: number
  incomeTotal: number
  importedExpenses: number
  importedIncomes: number
}

export interface ImportResult {
  imported: number
  skipped: number
  ignored: number
  errors: ImportError[]
  expenseIds: string[]
  incomeIds: string[]
  totals?: ImportTotals
  /** True when inserted rows reconcile exactly with the deduped selection. */
  reconciled?: boolean
}

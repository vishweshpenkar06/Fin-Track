import type { ColumnMapping, ImportError, NormalizedTransaction } from './types'

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9,
  september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
}

function toIso(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export type DateOrder = 'DMY' | 'MDY'

/**
 * Infer (but never auto-apply) a date order from sample values: a component
 * > 12 reveals its position. Returns null when ambiguous.
 */
export function suggestDateOrder(samples: string[]): DateOrder | null {
  let dmyEvidence = false
  let mdyEvidence = false
  for (const raw of samples) {
    const m = raw.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/)
    if (!m) continue
    if (Number(m[1]) > 12) dmyEvidence = true
    if (Number(m[2]) > 12) mdyEvidence = true
  }
  if (dmyEvidence && !mdyEvidence) return 'DMY'
  if (mdyEvidence && !dmyEvidence) return 'MDY'
  return null
}

export function parseDate(input: string, dateOrder: DateOrder = 'DMY'): string | null {
  const value = input.trim()
  if (!value) return null

  const iso = value.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (iso) return toIso(Number(iso[1]), Number(iso[2]), Number(iso[3]))

  const numeric = value.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/)
  if (numeric) {
    const year = numeric[3].length === 2 ? 2000 + Number(numeric[3]) : Number(numeric[3])
    // DMY (default, Indian banks): day first. MDY: month first.
    return dateOrder === 'MDY'
      ? toIso(year, Number(numeric[1]), Number(numeric[2]))
      : toIso(year, Number(numeric[2]), Number(numeric[1]))
  }

  const dayFirstMonthName = value.match(/^(\d{1,2})[-/\s]([A-Za-z]{3,9})[-/\s](\d{2,4})/)
  if (dayFirstMonthName) {
    const month = MONTHS[dayFirstMonthName[2].toLowerCase()]
    const year =
      dayFirstMonthName[3].length === 2
        ? 2000 + Number(dayFirstMonthName[3])
        : Number(dayFirstMonthName[3])
    return month ? toIso(year, month, Number(dayFirstMonthName[1])) : null
  }

  const monthNameFirst = value.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})/)
  if (monthNameFirst) {
    const month = MONTHS[monthNameFirst[1].toLowerCase()]
    return month ? toIso(Number(monthNameFirst[3]), month, Number(monthNameFirst[2])) : null
  }

  if (/^\d{5}$/.test(value)) {
    const serial = Number(value)
    if (serial > 20000 && serial < 80000) {
      const date = new Date(Date.UTC(1899, 11, 30) + serial * 86400000)
      return toIso(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate())
    }
  }

  return null
}

export function parseAmount(input: string): { amount: number; direction?: 'debit' | 'credit' } | null {
  let value = input.trim()
  if (!value || value === '-' || value === '--') return null

  let direction: 'debit' | 'credit' | undefined
  // No \b: "500.00Cr" has no word boundary between digit and letter.
  const suffix = value.match(/(cr|dr)\.?$/i)
  if (suffix) {
    direction = suffix[1].toLowerCase() === 'cr' ? 'credit' : 'debit'
    value = value.slice(0, suffix.index).trim()
  }

  let negative = false
  if (/^\(.*\)$/.test(value)) {
    negative = true
    value = value.slice(1, -1)
  }

  value = value.replace(/^(-?)rs\.?/i, '$1')
  // Decimal comma (European "123,45") vs thousands separators ("1,00,000",
  // "50,000.00"): a lone comma with 1-2 trailing digits and no dot is decimal.
  const cleaned = value.replace(/[₹$€£\s]/g, '')
  value = !cleaned.includes('.') && /^-?\d+,\d{1,2}$/.test(cleaned)
    ? cleaned.replace(',', '.')
    : cleaned.replace(/,/g, '')
  if (value.startsWith('-')) {
    negative = true
    value = value.slice(1)
  }
  if (value.endsWith('-')) {
    negative = true
    value = value.slice(0, -1)
  }

  if (!/^\d+(\.\d+)?$/.test(value)) return null

  const amount = Number(value)
  if (!Number.isFinite(amount)) return null

  return { amount: negative ? -amount : amount, direction }
}

export function normalizeDescription(input: string): string {
  return input
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function normalizeRow(
  row: Record<string, string>,
  mapping: ColumnMapping,
  rowNumber: number
): { transaction?: NormalizedTransaction; error?: ImportError } {
  const rawDate = row[mapping.date] ?? ''
  const date = parseDate(rawDate, mapping.dateOrder ?? 'DMY')
  if (!date) {
    return { error: { row: rowNumber, message: `Unrecognized date "${rawDate}"` } }
  }

  const description = normalizeDescription(row[mapping.description] ?? '') || 'Imported transaction'

  const debit = mapping.debit ? parseAmount(row[mapping.debit] ?? '') : null
  const credit = mapping.credit ? parseAmount(row[mapping.credit] ?? '') : null
  const amountColumn = mapping.amount ? parseAmount(row[mapping.amount] ?? '') : null

  let amount: number | null = null
  let type: 'expense' | 'income' | null = null

  const debitValue = debit?.amount ?? 0
  const creditValue = credit?.amount ?? 0

  if (debitValue > 0 && creditValue <= 0) {
    amount = debitValue
    type = 'expense'
  } else if (creditValue > 0 && debitValue <= 0) {
    amount = creditValue
    type = 'income'
  } else if (debitValue < 0 && creditValue === 0) {
    // Signed-ledger reversal: a negative debit is money coming back in.
    amount = Math.abs(debitValue)
    type = 'income'
  } else if (creditValue < 0 && debitValue === 0) {
    amount = Math.abs(creditValue)
    type = 'expense'
  } else if (amountColumn) {
    if (amountColumn.direction) {
      amount = Math.abs(amountColumn.amount)
      type = amountColumn.direction === 'debit' ? 'expense' : 'income'
    } else if (amountColumn.amount < 0) {
      amount = Math.abs(amountColumn.amount)
      type = 'expense'
    } else if (amountColumn.amount > 0) {
      amount = amountColumn.amount
      type = 'income'
    }
  }

  if (amount === null || type === null || amount <= 0) {
    return { error: { row: rowNumber, message: 'No debit, credit, or amount found' } }
  }

  const balanceValue = mapping.balance ? parseAmount(row[mapping.balance] ?? '') : null

  return {
    transaction: {
      date,
      description,
      amount: Math.round(amount * 100) / 100,
      type,
      balance: balanceValue?.amount,
      raw: row,
    },
  }
}

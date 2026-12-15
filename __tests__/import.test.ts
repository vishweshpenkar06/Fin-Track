import { describe, it, expect } from 'vitest'
import { parseCsv, parseStatementCsv, rowsToRecords } from '@/lib/import/csv'
import { detectBankTemplate, detectGenericMapping } from '@/lib/import/banks'
import { normalizeRow, parseAmount, parseDate } from '@/lib/import/normalize'
import { canonicalTransactionKey, hashTransaction, hashTransactions, partitionDuplicates } from '@/lib/import/dedupe'
import { LABELED_TRANSACTIONS } from './fixtures/labeled'
import {
  AXIS_CSV,
  EXPECTED_AXIS,
  EXPECTED_HDFC,
  EXPECTED_ICICI,
  EXPECTED_SBI,
  GENERIC_CSV,
  HDFC_CSV,
  ICICI_CSV,
  SBI_CSV,
} from './fixtures/statements'

function normalizeStatement(text: string, userId = 'user-1') {
  const table = parseStatementCsv(text)
  const detected = detectBankTemplate(table.headers)
  const mapping = detected?.mapping ?? detectGenericMapping(table.headers)
  expect(mapping).not.toBeNull()

  return rowsToRecords(table).map((row, index) => {
    const result = normalizeRow(row, mapping!, index + 2)
    expect(result.error).toBeUndefined()
    return result.transaction!
  })
}

describe('CSV parser', () => {
  it('parses quoted fields and escaped quotes', () => {
    const table = parseCsv('Date,Description,Amount\n2026-04-01,"Coffee, large",120\n2026-04-02,"He said ""hi""",50')
    expect(table.headers).toEqual(['Date', 'Description', 'Amount'])
    expect(table.rows[1][1]).toBe('He said "hi"')
  })

  it('detects semicolon delimiter', () => {
    const table = parseCsv(GENERIC_CSV)
    expect(table.delimiter).toBe(';')
    expect(table.rows).toHaveLength(2)
  })

  it('skips preamble rows before the header', () => {
    const table = parseStatementCsv(HDFC_CSV)
    expect(table.headers[1]).toBe('Narration')
    expect(table.rows).toHaveLength(4)
  })

  it('keeps empty trailing fields aligned', () => {
    const table = parseCsv('A,B,C\n1,,3')
    expect(table.rows[0]).toEqual(['1', '', '3'])
  })
})

describe('Date and amount normalization', () => {
  it('parses Indian and ISO date formats', () => {
    expect(parseDate('01/04/2026')).toBe('2026-04-01')
    expect(parseDate('01-04-2026')).toBe('2026-04-01')
    expect(parseDate('2026/4/1')).toBe('2026-04-01')
    expect(parseDate('02-Apr-2026')).toBe('2026-04-02')
    expect(parseDate('Apr 2, 2026')).toBe('2026-04-02')
  })

  it('rejects impossible dates', () => {
    expect(parseDate('31/02/2026')).toBeNull()
    expect(parseDate('not a date')).toBeNull()
  })

  it('parses currency, parentheses and Dr/Cr suffixes', () => {
    expect(parseAmount('₹1,23,456.78')?.amount).toBe(123456.78)
    expect(parseAmount('1,234.50 Dr')).toMatchObject({ amount: 1234.5, direction: 'debit' })
    expect(parseAmount('4,000.00 CR')).toMatchObject({ amount: 4000, direction: 'credit' })
    expect(parseAmount('(500)')?.amount).toBe(-500)
    expect(parseAmount('-')).toBeNull()
  })
})

describe('Bank statement templates', () => {
  it('imports HDFC rows as expenses and income', () => {
    const transactions = normalizeStatement(HDFC_CSV)
    expect(transactions).toHaveLength(EXPECTED_HDFC.length)

    EXPECTED_HDFC.forEach((expected, index) => {
      expect(transactions[index].date).toBe(expected.date)
      expect(transactions[index].amount).toBe(expected.amount)
      expect(transactions[index].type).toBe(expected.type)
      expect(transactions[index].description).toContain(expected.descriptionIncludes)
    })
  })

  it('imports ICICI rows', () => {
    const transactions = normalizeStatement(ICICI_CSV)
    expect(transactions).toHaveLength(3)
    expect(transactions.map((transaction) => transaction.amount)).toEqual(
      EXPECTED_ICICI.map((expected) => expected.amount)
    )
  })

  it('imports SBI rows', () => {
    const transactions = normalizeStatement(SBI_CSV)
    expect(transactions).toHaveLength(3)
    expect(transactions[1].amount).toBe(EXPECTED_SBI[1].amount)
    expect(transactions[2].type).toBe('income')
  })

  it('imports Axis rows', () => {
    const transactions = normalizeStatement(AXIS_CSV)
    expect(transactions).toHaveLength(2)
    expect(transactions.map((transaction) => transaction.amount)).toEqual(
      EXPECTED_AXIS.map((expected) => expected.amount)
    )
  })

  it('falls back to generic column mapping', () => {
    const transactions = normalizeStatement(GENERIC_CSV)
    expect(transactions).toHaveLength(2)
    expect(transactions[0].type).toBe('expense')
    expect(transactions[1].type).toBe('income')
  })
})

describe('Deduplication', () => {
  it('hashes identical transactions identically', async () => {
    const userId = 'user-1'
    const first = await hashTransaction(userId, {
      date: '2026-04-01',
      description: 'UPI-SWIGGY   ORDER',
      amount: 450,
      type: 'expense',
    })
    const second = await hashTransaction(userId, {
      date: '2026-04-01',
      description: 'upi-swiggy order',
      amount: 450,
      type: 'expense',
    })

    expect(first).toBe(second)
  })

  it('scopes hashes per user and type', async () => {
    const transaction = { date: '2026-04-01', description: 'Coffee', amount: 120, type: 'expense' as const }
    const hashA = await hashTransaction('user-a', transaction)
    const hashB = await hashTransaction('user-b', transaction)
    const incomeHash = await hashTransaction('user-a', { ...transaction, type: 'income' })

    expect(hashA).not.toBe(hashB)
    expect(hashA).not.toBe(incomeHash)
  })

  it('skips duplicates within a batch and against the database', () => {
    const hashes = ['a', 'b', 'a', 'c']
    const { uniqueIndexes, skipped } = partitionDuplicates(hashes, new Set(['c']))
    expect(uniqueIndexes).toEqual([0, 1])
    expect(skipped).toBe(2)
  })

  it('imports 200 rows in under 2 seconds', async () => {
    const started = performance.now()
    const transactions = LABELED_TRANSACTIONS.map((row, index) => ({
      date: `2026-04-${String((index % 28) + 1).padStart(2, '0')}`,
      description: row.description,
      amount: 100 + index,
      type: 'expense' as const,
    }))
    const hashes = await hashTransactions('perf-user', transactions)
    const elapsed = performance.now() - started

    expect(hashes).toHaveLength(200)
    expect(new Set(hashes).size).toBe(200)
    expect(elapsed).toBeLessThan(2000)
  })

  it('canonical key is stable', () => {
    const key = canonicalTransactionKey('u1', {
      date: '2026-04-01',
      description: '  Swiggy   Order ',
      amount: 450,
      type: 'expense',
    })
    expect(key).toBe('u1|2026-04-01|450.00|expense|swiggy order')
  })
})

describe('Sprint 03: PDF text parser', () => {
  it('parses amount+balance lines with Indian grouping intact', async () => {
    const { parseStatementText } = await import('@/lib/import/pdf')
    const text = [
      'HDFC Bank Statement',
      '01/04/2026 UPI/SWIGGY 450.00 50,000.00',
      '02/04/2026 SALARY ACME PVT 75,000.00 1,25,000.00',
      '03/04/2026 NETFLIX 649.00 1,24,351.00',
    ].join('\n')
    const table = parseStatementText(text)
    expect(table.headers).toEqual(['Date', 'Description', 'Amount', 'Balance'])
    expect(table.rows).toHaveLength(3)
    expect(table.rows[0]).toEqual(['01/04/2026', 'UPI/SWIGGY', '450.00', '50,000.00'])
    expect(table.rows[1][2]).toBe('75,000.00')
  })

  it('parses debit/credit/balance lines and month-name dates', async () => {
    const { parseStatementText } = await import('@/lib/import/pdf')
    const text = [
      '01 Apr 2026 RENT PAYMENT 15000.00 0.00 85,000.00',
      '02 Apr 2026 INTEREST 0.00 250.00 85,250.00',
    ].join('\n')
    const table = parseStatementText(text)
    expect(table.headers).toEqual(['Date', 'Description', 'Debit', 'Credit', 'Balance'])
    expect(table.rows[0][0]).toBe('01 Apr 2026')
    expect(table.rows[1][3]).toBe('250.00')
  })

  it('returns empty (no structure) for prose-only input', async () => {
    const { parseStatementText } = await import('@/lib/import/pdf')
    const table = parseStatementText('Dear customer, thank you for banking with us.\nTerms apply.')
    expect(table.headers).toEqual([])
    expect(table.rows).toEqual([])
  })
})

describe('Sprint 03: multiset dedupe', () => {
  it('imports both identical same-day transactions when DB is empty', async () => {
    const { partitionDuplicatesMultiset } = await import('@/lib/import/dedupe')
    const hashes = ['h1', 'h1']
    const { uniqueIndexes, effectiveHashes } = await partitionDuplicatesMultiset(hashes, new Map())
    expect(uniqueIndexes).toEqual([0, 1])
    expect(effectiveHashes[0]).toBe('h1')
    expect(effectiveHashes[1]).not.toBe('h1')
  })

  it('skips exactly the copies already in DB (3 in file, 1 in DB -> 2 import)', async () => {
    const { partitionDuplicatesMultiset } = await import('@/lib/import/dedupe')
    const { uniqueIndexes, skipped } = await partitionDuplicatesMultiset(
      ['h1', 'h1', 'h1'],
      new Map([['h1', 1]])
    )
    expect(uniqueIndexes).toEqual([1, 2])
    expect(skipped).toBe(1)
  })

  it('re-import is idempotent: all skipped when DB holds base + suffixed copies', async () => {
    const { partitionDuplicatesMultiset, occurrenceHash } = await import('@/lib/import/dedupe')
    const second = await occurrenceHash('h1', 2)
    const { uniqueIndexes } = await partitionDuplicatesMultiset(
      ['h1', 'h1'],
      new Map([['h1', 2]])
    )
    expect(uniqueIndexes).toEqual([])
    expect(second).not.toBe('h1')
  })
})

describe('Sprint 03: date order + decimal comma', () => {
  it('parses MDY numeric dates only when asked', () => {
    expect(parseDate('04/05/2026', 'MDY')).toBe('2026-04-05')
    expect(parseDate('04/05/2026', 'DMY')).toBe('2026-05-04')
    expect(parseDate('12/31/2026', 'MDY')).toBe('2026-12-31')
    expect(parseDate('12/31/2026', 'DMY')).toBeNull()
  })

  it('suggests order from unambiguous samples', async () => {
    const { suggestDateOrder } = await import('@/lib/import/normalize')
    expect(suggestDateOrder(['13/04/2026', '02/04/2026'])).toBe('DMY')
    expect(suggestDateOrder(['04/13/2026'])).toBe('MDY')
    expect(suggestDateOrder(['04/05/2026'])).toBeNull()
  })

  it('treats lone decimal comma as decimal, Indian grouping as thousands', () => {
    expect(parseAmount('123,45')?.amount).toBe(123.45)
    expect(parseAmount('1,00,000')?.amount).toBe(100000)
    expect(parseAmount('50,000.00')?.amount).toBe(50000)
    expect(parseAmount('1,234.56')?.amount).toBe(1234.56)
  })
})

'use server'

import { z } from 'zod'
import { and, eq, inArray } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { db } from '@/lib/db'
import { expense, income } from '@/lib/db/schema'
import { getUserId } from '@/lib/auth-utils'
import { parseStatementCsv, rowsToRecords } from '@/lib/import/csv'
import { detectBankTemplate, detectGenericMapping } from '@/lib/import/banks'
import { normalizeRow, suggestDateOrder } from '@/lib/import/normalize'
import { hashTransactions, partitionDuplicatesMultiset } from '@/lib/import/dedupe'
import { extractPdfText, parseStatementText, pdfFallbackMessage } from '@/lib/import/pdf'
import type {
  ColumnMapping,
  ImportError,
  ImportResult,
  NormalizedTransaction,
  PreviewResult,
} from '@/lib/import/types'
import { suggestCategory } from '@/lib/ai/categorizer'
import { getUserCategoryRules } from '@/lib/ai/user-rules'
import { syncRecurringSeriesForUser } from '@/lib/ai/recurring-store'
import { assertImportAllowed, assertNewAccountAllowed, assertTransactionLimit } from '@/lib/billing/usage'

const MAX_TEXT_BYTES = 5 * 1024 * 1024
const MAX_ROWS = 5000
const PREVIEW_ROWS = 10
const CHUNK_SIZE = 250

const sourceSchema = z.union([
  z.object({ kind: z.literal('csv'), text: z.string().min(1) }),
  z.object({
    kind: z.literal('pdf'),
    // ~5 MB binary as base64; byte check below is authoritative
    base64: z.string().min(1).max(7_340_032),
    password: z.string().max(200).optional(),
  }),
])

const mappingSchema = z.object({
  dateOrder: z.enum(['DMY', 'MDY']).optional(),
  date: z.string().min(1),
  description: z.string().min(1),
  debit: z.string().optional(),
  credit: z.string().optional(),
  amount: z.string().optional(),
  balance: z.string().optional(),
})

type StatementSource = z.infer<typeof sourceSchema>

async function readSourceText(source: StatementSource): Promise<{ text: string; rows: number }> {
  if (source.kind === 'csv') {
    if (Buffer.byteLength(source.text, 'utf8') > MAX_TEXT_BYTES) {
      throw new Error('File is too large. Maximum size is 5 MB.')
    }
    return { text: source.text, rows: 0 }
  }

  const bytes = Buffer.from(source.base64, 'base64')
  if (bytes.byteLength > MAX_TEXT_BYTES) {
    throw new Error('File is too large. Maximum size is 5 MB.')
  }

  try {
    const { text, pages } = await extractPdfText(new Uint8Array(bytes), source.password)
    // Decompression guard: a small PDF must not expand into unbounded text.
    if (Buffer.byteLength(text, 'utf8') > 10 * 1024 * 1024) {
      throw new Error('Extracted PDF text is too large. Upload a CSV instead.')
    }
    return { text, rows: pages }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (/password/i.test(message)) {
      throw new Error('This PDF is password-protected. Enter the password or upload a CSV instead.')
    }
    throw new Error(pdfFallbackMessage())
  }
}

function buildTable(text: string, kind: StatementSource['kind']) {
  // Sprint 03: PDFs go through the line parser, never the CSV parser.
  return kind === 'pdf' ? parseStatementText(text) : parseStatementCsv(text)
}

function buildPreview(text: string, kind: StatementSource['kind']): PreviewResult {
  const table = buildTable(text, kind)
  if (table.headers.length === 0 || table.rows.length === 0) {
    return {
      headers: [],
      rows: [],
      totalRows: 0,
      mapping: null,
      templateId: null,
      templateName: null,
      errors: [{ row: 0, message: 'No transaction rows found. Check that this is a CSV statement.' }],
    }
  }

  const detected = detectBankTemplate(table.headers)
  const mapping = detected?.mapping ?? detectGenericMapping(table.headers)
  const records = rowsToRecords(table)

  const errors: ImportError[] = []
  if (!mapping) {
    errors.push({
      row: 0,
      message: 'Could not detect date/description/amount columns. Map the columns manually below.',
    })
  }

  // Sprint 03 Task 3.5: totals over ALL rows, so the preview proves its math.
  let totals: PreviewResult['totals']
  let suggestedDateOrder: PreviewResult['suggestedDateOrder'] = null
  if (mapping) {
    let validRows = 0
    let errorRows = 0
    let debitTotal = 0
    let creditTotal = 0
    records.forEach((record, index) => {
      const result = normalizeRow(record, mapping, index + 2)
      if (result.transaction) {
        validRows++
        if (result.transaction.type === 'expense') debitTotal += result.transaction.amount
        else creditTotal += result.transaction.amount
      } else {
        errorRows++
      }
    })
    totals = {
      validRows,
      errorRows,
      debitTotal: Math.round(debitTotal * 100) / 100,
      creditTotal: Math.round(creditTotal * 100) / 100,
    }
    suggestedDateOrder = suggestDateOrder(records.slice(0, 50).map((r) => r[mapping.date] ?? ''))
  }

  return {
    headers: table.headers,
    rows: records.slice(0, PREVIEW_ROWS),
    totalRows: table.rows.length,
    mapping: mapping ?? null,
    templateId: detected?.template.id ?? null,
    templateName: detected?.template.name ?? null,
    errors,
    totals,
    suggestedDateOrder,
  }
}

export async function previewStatement(rawSource: StatementSource): Promise<PreviewResult> {
  await getUserId()
  const parsed = sourceSchema.safeParse(rawSource)
  if (!parsed.success) throw new Error('Invalid import file')

  const { text } = await readSourceText(parsed.data)
  return buildPreview(text, parsed.data.kind)
}

function validateMapping(mapping: ColumnMapping, headers: string[]): void {
  const known = new Set(headers)
  for (const column of [mapping.date, mapping.description, mapping.debit, mapping.credit, mapping.amount, mapping.balance]) {
    if (column && !known.has(column)) throw new Error(`Unknown column: ${column}`)
  }
  if (!mapping.debit && !mapping.credit && !mapping.amount) {
    throw new Error('Map at least one debit, credit, or amount column.')
  }
}

async function existingHashCounts(
  userId: string,
  hashes: string[]
): Promise<Map<string, number>> {
  const found = new Map<string, number>()

  for (let index = 0; index < hashes.length; index += CHUNK_SIZE) {
    const chunk = hashes.slice(index, index + CHUNK_SIZE)
    if (chunk.length === 0) continue

    const [expenseRows, incomeRows] = await Promise.all([
      db
        .select({ importHash: expense.importHash })
        .from(expense)
        .where(and(eq(expense.userId, userId), inArray(expense.importHash, chunk))),
      db
        .select({ importHash: income.importHash })
        .from(income)
        .where(and(eq(income.userId, userId), inArray(income.importHash, chunk))),
    ])

    for (const row of [...expenseRows, ...incomeRows]) {
      if (row.importHash) found.set(row.importHash, (found.get(row.importHash) ?? 0) + 1)
    }
  }

  return found
}

export async function importStatement(input: {
  source: StatementSource
  mapping: ColumnMapping
  paymentMethod?: string
}): Promise<ImportResult> {
  const userId = await getUserId()
  await assertImportAllowed(userId)
  await assertNewAccountAllowed(userId, input.paymentMethod)

  const parsedSource = sourceSchema.safeParse(input.source)
  if (!parsedSource.success) throw new Error('Invalid import file')

  const parsedMapping = mappingSchema.safeParse(input.mapping)
  if (!parsedMapping.success) throw new Error('Select the date, description, and amount columns.')

  const { text } = await readSourceText(parsedSource.data)
  const table = buildTable(text, parsedSource.data.kind)
  if (table.rows.length > MAX_ROWS) {
    throw new Error(`Too many rows. Split the file into chunks of ${MAX_ROWS} rows or fewer.`)
  }

  validateMapping(parsedMapping.data, table.headers)

  const records = rowsToRecords(table)
  const transactions: NormalizedTransaction[] = []
  const errors: ImportError[] = []

  records.forEach((record, index) => {
    const result = normalizeRow(record, parsedMapping.data, index + 2)
    if (result.transaction) transactions.push(result.transaction)
    else if (result.error && errors.length < 50) errors.push(result.error)
  })

  if (transactions.length === 0) {
    return { imported: 0, skipped: 0, ignored: 0, errors, expenseIds: [], incomeIds: [] }
  }

  await assertTransactionLimit(
    userId,
    transactions.filter((transaction) => transaction.type === 'expense').length
  )

  const hashes = await hashTransactions(
    userId,
    transactions.map((transaction) => ({
      date: transaction.date,
      description: transaction.description,
      amount: transaction.amount,
      type: transaction.type,
    }))
  )

  const existingCounts = await existingHashCounts(userId, [...new Set(hashes)])
  const { uniqueIndexes, skipped, effectiveHashes } = await partitionDuplicatesMultiset(
    hashes,
    existingCounts
  )
  const rules = await getUserCategoryRules(userId)
  const now = new Date()
  const paymentMethod = input.paymentMethod?.trim() || 'Imported'

  const newExpenses: Array<typeof expense.$inferInsert> = []
  const newIncome: Array<typeof income.$inferInsert> = []
  const expenseIds: string[] = []
  const incomeIds: string[] = []

  for (const index of uniqueIndexes) {
    const transaction = transactions[index]
    const hash = effectiveHashes[index]

    if (transaction.type === 'income') {
      const id = crypto.randomUUID()
      incomeIds.push(id)
      newIncome.push({
        id,
        userId,
        amount: transaction.amount.toFixed(2),
        source: 'Imported',
        date: transaction.date,
        description: transaction.description,
        importHash: hash,
        createdAt: now,
        updatedAt: now,
      })
      continue
    }

    const id = crypto.randomUUID()
    expenseIds.push(id)
    newExpenses.push({
      id,
      userId,
      amount: transaction.amount.toFixed(2),
      category: suggestCategory(transaction.description, rules) ?? 'Other',
      description: transaction.description,
      date: transaction.date,
      paymentMethod,
      importHash: hash,
      createdAt: now,
      updatedAt: now,
    })
  }

  for (let index = 0; index < newExpenses.length; index += CHUNK_SIZE) {
    const chunk = newExpenses.slice(index, index + CHUNK_SIZE)
    if (chunk.length > 0) await db.insert(expense).values(chunk)
  }

  for (let index = 0; index < newIncome.length; index += CHUNK_SIZE) {
    const chunk = newIncome.slice(index, index + CHUNK_SIZE)
    if (chunk.length > 0) await db.insert(income).values(chunk)
  }

  if (newExpenses.length > 0) {
    try {
      await syncRecurringSeriesForUser(userId)
    } catch (error) {
      console.error('Recurring detection after import failed:', error)
    }
  }

  revalidatePath('/expenses')
  revalidatePath('/dashboard')
  revalidatePath('/income')
  revalidatePath('/budgets')
  revalidatePath('/import')
  revalidatePath('/recurring')

  const round2 = (n: number) => Math.round(n * 100) / 100
  const totals = {
    expenseTotal: round2(newExpenses.reduce((sum, e) => sum + parseFloat(e.amount as string), 0)),
    incomeTotal: round2(newIncome.reduce((sum, i) => sum + parseFloat(i.amount as string), 0)),
    importedExpenses: newExpenses.length,
    importedIncomes: newIncome.length,
  }
  return {
    imported: newExpenses.length + newIncome.length,
    skipped,
    ignored: 0,
    errors,
    expenseIds,
    incomeIds,
    totals,
    reconciled: newExpenses.length + newIncome.length === uniqueIndexes.length,
  }
}

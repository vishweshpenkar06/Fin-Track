export interface PdfExtraction {
  text: string
  pages: number
}

export async function extractPdfText(
  data: Uint8Array,
  password?: string
): Promise<PdfExtraction> {
  const { extractText, getDocumentProxy } = await import('unpdf')

  const document = await getDocumentProxy(data, password ? { password } : undefined)
  const { text, totalPages } = await extractText(document, { mergePages: true })

  return {
    text: Array.isArray(text) ? text.join('\n') : text,
    pages: totalPages,
  }
}

export function pdfFallbackMessage(): string {
  return 'This PDF has no readable text (it may be scanned or password-protected). Export a CSV statement from your bank and upload that instead.'
}

import type { CsvTable } from './types'
import { parseDate } from './normalize'

const NUMERIC_TOKEN = /^[+-]?[\d,]+(\.\d+)?$/
const DATE_TOKEN = /^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/
const ISO_DATE_TOKEN = /^\d{4}-\d{2}-\d{2}$/
const MONTH_NAME_TOKEN = /^[A-Za-z]{3,9}$/

interface PdfLineRow {
  date: string
  description: string
  trailing: string[]
}

/**
 * Parse one statement line: leading date (numeric, ISO, or "01 Apr 2026"),
 * free-text description in the middle, 1–3 trailing numeric tokens
 * (amount [balance] or debit/credit/balance) at the right.
 */
function parsePdfLine(line: string): PdfLineRow | null {
  const tokens = line.trim().split(/\s+/).filter(Boolean)
  if (tokens.length < 3) return null

  let dateEnd = 0
  if (DATE_TOKEN.test(tokens[0]) || ISO_DATE_TOKEN.test(tokens[0])) {
    dateEnd = 1
  } else if (
    tokens.length >= 3 &&
    /^\d{1,2}$/.test(tokens[0]) &&
    MONTH_NAME_TOKEN.test(tokens[1]) &&
    /^\d{4}$/.test(tokens[2])
  ) {
    dateEnd = 3
  } else {
    return null
  }

  const rest = tokens.slice(dateEnd)
  const trailing: string[] = []
  while (rest.length > trailing.length && NUMERIC_TOKEN.test(rest[rest.length - 1 - trailing.length])) {
    trailing.unshift(rest[rest.length - 1 - trailing.length])
  }
  if (trailing.length === 0 || trailing.length > 3) return null

  const description = rest.slice(0, rest.length - trailing.length).join(' ').trim()
  if (!description) return null
  return { date: tokens.slice(0, dateEnd).join(' '), description, trailing }
}

/**
 * Turn extracted PDF text into a table the existing mapping/preview flow can
 * consume (Sprint 03 Task 3.1). Column shape is chosen by the majority
 * trailing-numeric count: 3 -> Debit/Credit/Balance, else Amount/Balance.
 * Returns an empty table when no column structure is found, so callers can
 * show a clear error instead of a garbage preview.
 */
export function parseStatementText(text: string): CsvTable {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
  const parsed: PdfLineRow[] = []
  let nonEmpty = 0
  for (const line of lines) {
    if (!line.trim()) continue
    nonEmpty++
    const row = parsePdfLine(line)
    if (row && parseDate(row.date)) parsed.push(row)
  }

  if (parsed.length === 0 || parsed.length < nonEmpty * 0.3) {
    return { headers: [], rows: [], delimiter: ' ' }
  }

  const threeCol = parsed.filter((r) => r.trailing.length >= 3).length >= parsed.length / 2
  if (threeCol) {
    return {
      headers: ['Date', 'Description', 'Debit', 'Credit', 'Balance'],
      rows: parsed.map((r) => [r.date, r.description, r.trailing[0] ?? '', r.trailing[1] ?? '', r.trailing[2] ?? '']),
      delimiter: ' ',
    }
  }
  return {
    headers: ['Date', 'Description', 'Amount', 'Balance'],
    rows: parsed.map((r) => [r.date, r.description, r.trailing[0] ?? '', r.trailing[1] ?? '']),
    delimiter: ' ',
  }
}

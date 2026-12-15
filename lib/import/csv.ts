import type { CsvTable } from './types'

const DELIMITERS = [',', ';', '\t', '|']

export function detectDelimiter(text: string): string {
  const firstLine = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? ''
  let best = ','
  let bestCount = -1

  for (const delimiter of DELIMITERS) {
    let count = 0
    let quoted = false
    for (const char of firstLine) {
      if (char === '"') quoted = !quoted
      else if (char === delimiter && !quoted) count++
    }
    if (count > bestCount) {
      best = delimiter
      bestCount = count
    }
  }

  return best
}

export function parseCsv(text: string, delimiter?: string): CsvTable {
  const input = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const sep = delimiter ?? detectDelimiter(input)
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false

  const pushField = () => {
    row.push(field)
    field = ''
  }

  const pushRow = () => {
    pushField()
    if (row.some((value) => value.trim() !== '')) rows.push(row)
    row = []
  }

  for (let i = 0; i < input.length; i++) {
    const char = input[i]

    if (quoted) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"'
          i++
        } else {
          quoted = false
        }
      } else {
        field += char
      }
      continue
    }

    if (char === '"') {
      quoted = true
    } else if (char === sep) {
      pushField()
    } else if (char === '\n') {
      pushRow()
    } else {
      field += char
    }
  }

  if (field !== '' || row.length > 0) pushRow()

  if (rows.length === 0) {
    return { headers: [], rows: [], delimiter: sep }
  }

  const headers = rows[0].map((header, index) => {
    const cleaned = header.trim()
    return cleaned === '' ? `Column ${index + 1}` : cleaned
  })

  return {
    headers,
    rows: rows.slice(1).map((values) => {
      const padded = values.slice(0, headers.length)
      while (padded.length < headers.length) padded.push('')
      return padded
    }),
    delimiter: sep,
  }
}

export function rowsToRecords(table: CsvTable): Record<string, string>[] {
  return table.rows.map((row) =>
    Object.fromEntries(table.headers.map((header, index) => [header, row[index] ?? '']))
  )
}

export function findHeaderRowIndex(text: string): number {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).slice(0, 25)
  const dateWords = ['date', 'txn', 'transaction', 'value dt', 'tran date']
  const descriptionWords = ['description', 'narration', 'particulars', 'remarks', 'details']

  for (let index = 0; index < lines.length; index++) {
    const lower = lines[index].toLowerCase()
    const hasDate = dateWords.some((word) => lower.includes(word))
    const hasDescription = descriptionWords.some((word) => lower.includes(word))
    if (hasDate && hasDescription) return index
  }

  return 0
}

export function parseStatementCsv(text: string): CsvTable {
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const headerIndex = findHeaderRowIndex(normalized)

  if (headerIndex === 0) return parseCsv(normalized)

  return parseCsv(normalized.split('\n').slice(headerIndex).join('\n'))
}

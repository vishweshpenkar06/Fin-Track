import { z } from 'zod'

/** True iff `value` is a real calendar date in YYYY-MM-DD form. */
export function isValidIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

/** True iff `value` is YYYY-MM with a real month (01–12). */
export function isValidMonth(value: string): boolean {
  const match = /^\d{4}-(\d{2})$/.exec(value)
  if (!match) return false
  const month = Number(match[1])
  return month >= 1 && month <= 12
}

/**
 * Shared date validators. Regex-only checks accepted impossible dates like
 * 2026-13-40, which then exploded as Postgres 500s instead of field errors.
 */
export const isoDate = z
  .string()
  .refine(isValidIsoDate, 'Date must be a real date in YYYY-MM-DD format')

export const isoMonth = z
  .string()
  .refine(isValidMonth, 'Month must be YYYY-MM with month 01-12')

/**
 * Currency formatting (Sprint 06 Task 6.1). Amounts stay stored as plain
 * numbers; this is display-only. `Intl.NumberFormat` handles symbol,
 * grouping (en-IN lakh/crore for INR), and decimals per currency.
 */
export function normalizeCurrency(currency?: string | null): string {
  const code = (currency ?? '').trim().toUpperCase()
  return /^[A-Z]{3}$/.test(code) ? code : 'INR'
}

export function formatMoney(value: number | string, currency?: string | null): string {
  const amount = typeof value === 'string' ? parseFloat(value) : value
  const code = normalizeCurrency(currency)
  const safe = Number.isFinite(amount) ? amount : 0
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: code,
      maximumFractionDigits: 2,
    }).format(safe)
  } catch {
    return `${code} ${safe.toFixed(2)}`
  }
}

export function currencySymbol(currency?: string | null): string {
  const code = normalizeCurrency(currency)
  try {
    const parts = new Intl.NumberFormat('en-IN', { style: 'currency', currency: code }).formatToParts(0)
    return parts.find((p) => p.type === 'currency')?.value ?? code
  } catch {
    return code
  }
}

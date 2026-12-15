const BANK_NOISE = new Set([
  'upi', 'pos', 'neft', 'imps', 'rtgs', 'ach', 'nach', 'txn', 'transaction',
  'payment', 'paymentfrom', 'transfer', 'ref', 'reference', 'chq', 'cheque',
  'debit', 'credit', 'card', 'visa', 'mastercard', 'rupay', 'atm', 'cash',
  'online', 'mobile', 'bank', 'inb', 'in', 'to', 'from', 'via', 'by', 'for',
  'dr', 'cr', 'successful', 'success', 'failed', 'sent', 'received',
])

const CITY_SUFFIXES = new Set([
  'mumbai', 'bombay', 'delhi', 'newdelhi', 'new', 'bangalore', 'bengaluru',
  'pune', 'hyderabad', 'chennai', 'madras', 'kolkata', 'calcutta', 'gurgaon',
  'gurugram', 'noida', 'thane', 'navi', 'ahmedabad', 'jaipur', 'lucknow',
  'chandigarh', 'indore', 'bhopal', 'kochi', 'coimbatore', 'surat', 'nagpur',
  'india', 'indian', 'ltd', 'limited', 'pvt', 'private', 'llp', 'inc', 'corp',
  'corporation', 'services', 'service', 'solutions', 'technologies', 'tech',
])

const UPI_HANDLE = /@[a-z0-9.-]+/gi
const LONG_NUMBER = /\b\d{4,}\b/g
const MIXED_REFERENCE = /\b(?=[a-z0-9]*\d)[a-z0-9]{8,}\b/g
const PUNCTUATION = /[^a-z0-9\s]/g

export function normalizeMerchant(description: string): string {
  if (!description) return ''

  const tokens = description
    .toLowerCase()
    .replace(UPI_HANDLE, ' ')
    .replace(LONG_NUMBER, ' ')
    .replace(MIXED_REFERENCE, ' ')
    .replace(PUNCTUATION, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .filter((token) => !BANK_NOISE.has(token) && !CITY_SUFFIXES.has(token) && token.length > 1)

  return tokens.join(' ').trim()
}

export function merchantTokens(description: string): string[] {
  return normalizeMerchant(description).split(' ').filter(Boolean)
}

export function deriveRulePattern(description: string): string {
  return merchantTokens(description).slice(0, 3).join(' ')
}

export function sameMerchant(a: string, b: string): boolean {
  const left = normalizeMerchant(a)
  const right = normalizeMerchant(b)
  if (!left || !right) return false
  if (left === right) return true

  const leftTokens = new Set(left.split(' '))
  const rightTokens = new Set(right.split(' '))
  let shared = 0
  for (const token of leftTokens) {
    if (rightTokens.has(token)) shared++
  }

  return shared >= Math.min(2, Math.min(leftTokens.size, rightTokens.size))
}

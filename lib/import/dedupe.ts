import { normalizeDescription } from './normalize'

export interface HashableTransaction {
  date: string
  description: string
  amount: number
  type?: 'expense' | 'income'
}

export function canonicalTransactionKey(
  userId: string,
  transaction: HashableTransaction
): string {
  return [
    userId,
    transaction.date,
    transaction.amount.toFixed(2),
    transaction.type ?? 'expense',
    normalizeDescription(transaction.description).toLowerCase(),
  ].join('|')
}

export async function hashTransaction(
  userId: string,
  transaction: HashableTransaction
): Promise<string> {
  const data = new TextEncoder().encode(canonicalTransactionKey(userId, transaction))
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export async function hashTransactions(
  userId: string,
  transactions: HashableTransaction[]
): Promise<string[]> {
  return Promise.all(transactions.map((transaction) => hashTransaction(userId, transaction)))
}

export function partitionDuplicates(
  hashes: string[],
  existing: Set<string>
): { uniqueIndexes: number[]; skipped: number } {
  const seen = new Set<string>()
  const uniqueIndexes: number[] = []

  hashes.forEach((hash, index) => {
    if (existing.has(hash) || seen.has(hash)) return
    seen.add(hash)
    uniqueIndexes.push(index)
  })

  return { uniqueIndexes, skipped: hashes.length - uniqueIndexes.length }
}

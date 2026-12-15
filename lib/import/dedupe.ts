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

/**
 * Occurrence-suffixed hash for the n-th identical transaction (Sprint 03).
 * Occurrence 1 keeps the legacy hash (backwards compatible with rows stored
 * before this change); occurrence k>1 hashes `key|#k`. This lets genuinely
 * repeated identical transactions (two Rs50 rides/day) all import, while a
 * re-import of the same file maps deterministically onto the same hashes
 * and inserts nothing. Ceiling: occurrence order is the only disambiguator —
 * a *different* later file with fewer identical rows still looks like a
 * re-import (same as the old set-based behavior, strictly no worse).
 */
export async function occurrenceHash(baseHash: string, occurrence: number): Promise<string> {
  if (occurrence <= 1) return baseHash
  const data = new TextEncoder().encode(`${baseHash}|#${occurrence}`)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * Multiset partition: `existingCounts` maps base hash -> copies already in DB.
 * The first `count` occurrences in the file are duplicates; later occurrences
 * are unique and get occurrence-suffixed effective hashes (see above).
 */
export async function partitionDuplicatesMultiset(
  hashes: string[],
  existingCounts: Map<string, number>
): Promise<{ uniqueIndexes: number[]; skipped: number; effectiveHashes: string[] }> {
  const seen = new Map<string, number>()
  const uniqueIndexes: number[] = []
  const effectiveHashes: string[] = new Array(hashes.length).fill('')
  for (let index = 0; index < hashes.length; index++) {
    const hash = hashes[index]
    const occurrence = (seen.get(hash) ?? 0) + 1
    seen.set(hash, occurrence)
    if (occurrence <= (existingCounts.get(hash) ?? 0)) {
      effectiveHashes[index] = hash
      continue
    }
    uniqueIndexes.push(index)
    effectiveHashes[index] = await occurrenceHash(hash, occurrence)
  }
  return { uniqueIndexes, skipped: hashes.length - uniqueIndexes.length, effectiveHashes }
}

import { formatLocalDate } from '@/lib/date-utils'
import { normalizeDescription } from '@/lib/import/normalize'
import { normalizeMerchant } from './normalize-merchant'

export type RecurringFrequency = 'weekly' | 'monthly' | 'yearly'

export interface RecurringInput {
  id?: string
  date: string
  amount: number
  description: string
  category?: string
}

export interface DetectedRecurring {
  merchantPattern: string
  displayName: string
  category: string
  frequency: RecurringFrequency
  averageAmount: number
  lastDate: string
  nextExpectedDate: string
  occurrences: number
  confidence: number
  transactionIds: string[]
}

interface FrequencyWindow {
  min: number
  max: number
  days: number
}

const WINDOWS: Record<RecurringFrequency, FrequencyWindow> = {
  weekly: { min: 5, max: 9, days: 7 },
  monthly: { min: 27, max: 32, days: 30.44 },
  yearly: { min: 355, max: 375, days: 365.25 },
}

const FREQUENCY_ORDER: RecurringFrequency[] = ['weekly', 'monthly', 'yearly']

function parseIso(date: string): number {
  const [year, month, day] = date.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

function daysBetween(from: string, to: string): number {
  return Math.round((parseIso(to) - parseIso(from)) / 86400000)
}

function addDays(date: string, days: number): string {
  const next = new Date(parseIso(date) + days * 86400000)
  return next.toISOString().slice(0, 10)
}

function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number)
  const target = new Date(Date.UTC(year, month - 1 + months, 1))
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(day, lastDay))
  return target.toISOString().slice(0, 10)
}

function addYears(date: string, years: number): string {
  const [year, month, day] = date.split('-').map(Number)
  const target = new Date(Date.UTC(year + years, month - 1, 1))
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(day, lastDay))
  return target.toISOString().slice(0, 10)
}

function nextDate(date: string, frequency: RecurringFrequency): string {
  if (frequency === 'weekly') return addDays(date, 7)
  if (frequency === 'monthly') return addMonths(date, 1)
  return addYears(date, 1)
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function coefficientOfVariation(values: number[]): number {
  if (values.length === 0) return 0
  const average = mean(values)
  if (average === 0) return 0
  const variance = mean(values.map((value) => (value - average) ** 2))
  return Math.sqrt(variance) / average
}

function clusterByAmount(
  transactions: RecurringInput[],
  tolerance = 0.2
): RecurringInput[][] {
  const clusters: Array<{ items: RecurringInput[]; average: number }> = []

  for (const transaction of transactions) {
    let bestIndex = -1
    let bestDistance = Infinity

    clusters.forEach((cluster, index) => {
      const distance = Math.abs(transaction.amount - cluster.average) / Math.max(cluster.average, 1)
      if (distance <= tolerance && distance < bestDistance) {
        bestDistance = distance
        bestIndex = index
      }
    })

    if (bestIndex === -1) {
      clusters.push({ items: [transaction], average: transaction.amount })
    } else {
      const cluster = clusters[bestIndex]
      cluster.items.push(transaction)
      cluster.average = mean(cluster.items.map((item) => item.amount))
    }
  }

  return clusters.map((cluster) => cluster.items)
}

function scoreFrequency(
  transactions: RecurringInput[],
  frequency: RecurringFrequency
): { confidence: number; consistency: number } | null {
  if (transactions.length < 3) return null

  const window = WINDOWS[frequency]
  const gaps: number[] = []
  for (let index = 1; index < transactions.length; index++) {
    gaps.push(daysBetween(transactions[index - 1].date, transactions[index].date))
  }

  const within = gaps.filter((gap) => gap >= window.min && gap <= window.max).length
  const consistency = gaps.length === 0 ? 0 : within / gaps.length
  if (consistency < 0.66) return null

  const amounts = transactions.map((transaction) => transaction.amount)
  const cv = coefficientOfVariation(amounts)
  const amountStability = 1 - Math.min(cv / 0.3, 1)
  const confidence = Math.round((0.65 * consistency + 0.35 * amountStability) * 100)

  return { confidence, consistency }
}

function pickFrequency(
  transactions: RecurringInput[]
): { frequency: RecurringFrequency; confidence: number } | null {
  let best: { frequency: RecurringFrequency; confidence: number } | null = null

  for (const frequency of FREQUENCY_ORDER) {
    const scored = scoreFrequency(transactions, frequency)
    if (!scored || scored.confidence < 60) continue
    if (!best || scored.confidence > best.confidence) {
      best = { frequency, confidence: scored.confidence }
    }
  }

  return best
}

export function detectRecurring(
  transactions: RecurringInput[],
  today = formatLocalDate(new Date())
): DetectedRecurring[] {
  const groups = new Map<string, RecurringInput[]>()

  for (const transaction of transactions) {
    const merchant = normalizeMerchant(transaction.description) ||
      normalizeDescription(transaction.description).toLowerCase()
    if (!merchant) continue

    const key = merchant.split(' ').slice(0, 4).join(' ')
    const group = groups.get(key) ?? []
    group.push(transaction)
    groups.set(key, group)
  }

  const detected: DetectedRecurring[] = []

  for (const [merchantPattern, group] of groups) {
    if (group.length < 3) continue

    const sorted = [...group].sort((a, b) => a.date.localeCompare(b.date))

    for (const cluster of clusterByAmount(sorted)) {
      if (cluster.length < 3) continue

      const picked = pickFrequency(cluster)
      if (!picked) continue

      const lastTransaction = cluster[cluster.length - 1]
      const maxAge = WINDOWS[picked.frequency].days * 2.2
      const age = daysBetween(lastTransaction.date, today)
      if (age > maxAge) continue

      const amounts = cluster.map((transaction) => transaction.amount)
      const descriptionCounts = new Map<string, number>()
      for (const transaction of cluster) {
        const description = normalizeDescription(transaction.description)
        descriptionCounts.set(description, (descriptionCounts.get(description) ?? 0) + 1)
      }
      const displayName = [...descriptionCounts.entries()].sort((a, b) => b[1] - a[1])[0][0]

      detected.push({
        merchantPattern,
        displayName,
        category: lastTransaction.category ?? 'Other',
        frequency: picked.frequency,
        averageAmount: Math.round(mean(amounts) * 100) / 100,
        lastDate: lastTransaction.date,
        nextExpectedDate: nextDate(lastTransaction.date, picked.frequency),
        occurrences: cluster.length,
        confidence: picked.confidence,
        transactionIds: cluster
          .map((transaction) => transaction.id)
          .filter((id): id is string => Boolean(id)),
      })
    }
  }

  return detected.sort((a, b) => a.nextExpectedDate.localeCompare(b.nextExpectedDate))
}

export function monthlyEquivalent(amount: number, frequency: RecurringFrequency): number {
  if (frequency === 'weekly') return (amount * 52) / 12
  if (frequency === 'yearly') return amount / 12
  return amount
}

export function daysUntil(date: string, today = formatLocalDate(new Date())): number {
  return daysBetween(today, date)
}

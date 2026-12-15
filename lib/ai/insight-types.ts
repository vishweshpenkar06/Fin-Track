export type InsightType =
  | 'narrative'
  | 'prediction'
  | 'anomaly'
  | 'recommendation'
  | 'suggestion'
  | 'subscription'
  | 'budget'

export interface InsightEvidence {
  label: string
  value: string
  href?: string
  transactionIds?: string[]
}

export interface AIInsight {
  type: InsightType
  title: string
  description: string
  severity: 'info' | 'warning' | 'alert'
  category?: string
  amount?: number
  confidence?: number
  evidence: InsightEvidence[]
}

import { deriveRulePattern, normalizeMerchant } from './normalize-merchant'

export interface CategoryRule {
  merchantPattern: string
  category: string
}

export interface RuleMatch extends CategoryRule {
  normalizedPattern: string
}

export function applyRules(
  description: string,
  rules: CategoryRule[]
): RuleMatch | null {
  const merchant = normalizeMerchant(description)
  if (!merchant || rules.length === 0) return null

  let best: RuleMatch | null = null

  for (const rule of rules) {
    const pattern = normalizeMerchant(rule.merchantPattern)
    if (!pattern) continue

    if (merchant.includes(pattern) || pattern.includes(merchant)) {
      if (!best || pattern.length > best.normalizedPattern.length) {
        best = { ...rule, normalizedPattern: pattern }
      }
    }
  }

  return best
}

export function ruleFromCorrection(description: string, category: string): CategoryRule | null {
  const merchantPattern = deriveRulePattern(description)
  if (!merchantPattern) return null
  return { merchantPattern, category }
}

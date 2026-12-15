// Rule-based categorization — no external API required.
// User rules always win, then weighted keyword matches.

import { applyRules, type CategoryRule } from './rules'

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  Dining: [
    'restaurant', 'food', 'coffee', 'starbucks', 'mcdonald', 'pizza', 'burger', 'sushi',
    'cafe', 'diner', 'lunch', 'dinner', 'breakfast', 'meal', 'takeout',
    'doordash', 'ubereats', 'uber eats', 'grubhub', 'swiggy', 'zomato', 'dominos',
    'kfc', 'subway', 'dunkin', 'barista', 'chai', 'bakery', 'biryani', 'eatfit',
  ],
  Groceries: [
    'grocery', 'groceries', 'walmart', 'target', 'costco', 'whole foods', 'trader joe',
    'aldi', 'kroger', 'safeway', 'publix', 'supermarket', 'produce', 'dairy',
    'bigbasket', 'big basket', 'blinkit', 'zepto', 'dmart', 'd mart', 'jiomart',
    'reliance fresh', 'more supermarket', 'instamart', 'grofers', 'spencers',
  ],
  Transport: [
    'uber', 'ola', 'lyft', 'rapido', 'gas', 'fuel', 'petrol', 'diesel', 'oil change',
    'tire', 'parking', 'toll', 'fastag', 'transit', 'metro', 'bus pass', 'train',
    'irctc', 'railway', 'airline', 'flight', 'rental car', 'car wash', 'cab',
  ],
  Entertainment: [
    'netflix', 'spotify', 'hulu', 'disney plus', 'hotstar', 'movie', 'cinema',
    'concert', 'ticket', 'game', 'steam', 'playstation', 'xbox', 'nintendo',
    'bookmyshow', 'pvr', 'inox', 'book', 'kindle', 'audible', 'youtube premium',
  ],
  Utilities: [
    'electric', 'electricity', 'water bill', 'internet', 'wifi', 'broadband',
    'phone bill', 'mobile bill', 'verizon', 'comcast', 'utility', 'jio', 'airtel',
    'vi', 'vodafone', 'bsnl', 'gas bill', 'piped gas', 'mahanagar gas',
  ],
  Rent: ['rent', 'lease', 'apartment', 'mortgage', 'housing', 'landlord', 'maintenance charges'],
  Healthcare: [
    'doctor', 'hospital', 'pharmacy', 'cvs', 'walgreen', 'medical', 'dental',
    'vision', 'health', 'apollo', 'practo', '1mg', 'pharmeasy', 'netmeds',
    'diagnostic', 'clinic', 'pathology',
  ],
  Shopping: [
    'amazon', 'flipkart', 'myntra', 'ajio', 'nykaa', 'meesho', 'ebay', 'etsy',
    'clothing', 'shoes', 'electronics', 'apple store', 'best buy', 'croma',
    'reliance digital', 'decathlon', 'ikea', 'lifestyle', 'shoppers stop',
  ],
  Education: [
    'tuition', 'school', 'university', 'college', 'course', 'udemy', 'coursera',
    'textbook', 'supplies', 'byju', 'unacademy', 'vedantu', 'exam fee', 'library',
  ],
  Subscriptions: [
    'membership', 'gym', 'fitness', 'cult fit', 'cultfit', 'pro plan', 'annual plan',
    'google one', 'icloud', 'adobe', 'notion', 'chatgpt', 'annual fee', 'prime membership',
  ],
  Insurance: [
    'insurance', 'policy premium', 'lic', 'life insurance', 'max life', 'hdfc life',
    'icici prudential', 'policybazaar', 'acko', 'star health', 'niva bupa',
  ],
  Fees: [
    'late fee', 'bank charge', 'service charge', 'atm fee', 'penalty', 'interest charge',
    'processing fee', 'convenience fee', 'annual charge', 'gst', 'overdraft',
  ],
  Transfer: [
    'self transfer', 'transfer to', 'credit card payment', 'card bill', 'wallet topup',
    'wallet top up', 'fund transfer', 'sent to', 'paid to',
  ],
  Income: [
    'salary', 'paycheck', 'direct deposit', 'freelance', 'payment received',
    'dividend', 'interest earned', 'interest credit', 'refund', 'cashback', 'reimbursement',
  ],
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function matchesKeyword(haystack: string, keyword: string): boolean {
  return new RegExp(`(^|[^a-z0-9])${escapeRegex(keyword)}([^a-z0-9]|$)`, 'i').test(haystack)
}

interface ScoredCategory {
  category: string
  score: number
  matches: number
  matchedLength: number
}

function scoreCategories(description: string): ScoredCategory[] {
  const lower = description.toLowerCase()
  const scored: ScoredCategory[] = []

  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    let score = 0
    let matches = 0
    let matchedLength = 0

    for (const keyword of keywords) {
      if (matchesKeyword(lower, keyword)) {
        score += keyword.length
        matches++
        matchedLength += keyword.length
      }
    }

    if (score > 0) scored.push({ category, score, matches, matchedLength })
  }

  return scored.sort((a, b) => b.score - a.score)
}

export function suggestCategory(
  description: string,
  rules: CategoryRule[] = []
): string | null {
  if (!description) return null

  const rule = applyRules(description, rules)
  if (rule) return rule.category

  const scored = scoreCategories(description)
  return scored[0]?.category ?? null
}

export function getSuggestionConfidence(
  description: string,
  rules: CategoryRule[] = []
): number {
  if (!description) return 0

  const rule = applyRules(description, rules)
  if (rule) return 1

  const scored = scoreCategories(description)
  const best = scored[0]
  if (!best) return 0

  const confidence = 0.4 + Math.min(best.matches, 3) * 0.15 + (Math.min(best.matchedLength, 12) / 12) * 0.25
  return Math.round(Math.min(confidence, 0.99) * 100) / 100
}

export function categorize(
  description: string,
  rules: CategoryRule[] = []
): { category: string; confidence: number } {
  const category = suggestCategory(description, rules) ?? 'Other'
  return { category, confidence: getSuggestionConfidence(description, rules) }
}

export const CATEGORIES = [
  'Dining',
  'Groceries',
  'Transport',
  'Entertainment',
  'Utilities',
  'Rent',
  'Healthcare',
  'Shopping',
  'Education',
  'Subscriptions',
  'Insurance',
  'Fees',
  'Transfer',
  'Income',
  'Other',
] as const

export type Category = (typeof CATEGORIES)[number]

export const EXPENSE_CATEGORIES = CATEGORIES.filter(
  (category) => category !== 'Income'
) as Exclude<Category, 'Income'>[]

export function getCategoryColor(category: string): string {
  const colors: Record<string, string> = {
    Dining: '#FF6B6B',
    Groceries: '#22C55E',
    Transport: '#FFB84D',
    Entertainment: '#8B5CF6',
    Utilities: '#06B6D4',
    Rent: '#4F8CFF',
    Healthcare: '#F43F5E',
    Shopping: '#EC4899',
    Education: '#6366F1',
    Subscriptions: '#A855F7',
    Insurance: '#14B8A6',
    Fees: '#64748B',
    Transfer: '#94A3B8',
    Income: '#22C55E',
    Other: '#9AA1AB',
  }
  return colors[category] || '#9AA1AB'
}

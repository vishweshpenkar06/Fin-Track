export interface LabeledTransaction {
  description: string
  expected: string
}

const BASE: Array<[string, string]> = [
  ['Swiggy order 4821', 'Dining'],
  ['Zomato food delivery', 'Dining'],
  ['Starbucks coffee', 'Dining'],
  ['Dominos pizza', 'Dining'],
  ['BigBasket groceries', 'Groceries'],
  ['Blinkit order', 'Groceries'],
  ['Zepto delivery', 'Groceries'],
  ['DMart supermarket', 'Groceries'],
  ['Uber ride', 'Transport'],
  ['Ola cab', 'Transport'],
  ['IRCTC train ticket', 'Transport'],
  ['Indian Oil petrol', 'Transport'],
  ['Netflix monthly', 'Entertainment'],
  ['Spotify premium', 'Entertainment'],
  ['BookMyShow tickets', 'Entertainment'],
  ['PVR cinema', 'Entertainment'],
  ['Airtel postpaid bill', 'Utilities'],
  ['Jio recharge', 'Utilities'],
  ['Electricity bill', 'Utilities'],
  ['ACT broadband', 'Utilities'],
  ['Monthly rent payment', 'Rent'],
  ['Landlord rent', 'Rent'],
  ['Apollo pharmacy', 'Healthcare'],
  ['Practo consultation', 'Healthcare'],
  ['1mg medicines', 'Healthcare'],
  ['Max hospital', 'Healthcare'],
  ['Amazon order', 'Shopping'],
  ['Flipkart delivery', 'Shopping'],
  ['Myntra clothing', 'Shopping'],
  ['Croma electronics', 'Shopping'],
  ['Udemy course', 'Education'],
  ['Coursera subscription', 'Education'],
  ['Byju classes', 'Education'],
  ['College tuition', 'Education'],
  ['Gym membership', 'Subscriptions'],
  ['Google One plan', 'Subscriptions'],
  ['Adobe creative cloud', 'Subscriptions'],
  ['Cult fit membership', 'Subscriptions'],
  ['LIC policy premium', 'Insurance'],
  ['HDFC Life insurance', 'Insurance'],
  ['Star Health policy', 'Insurance'],
  ['Bank late fee', 'Fees'],
  ['ATM fee', 'Fees'],
  ['Credit card processing fee', 'Fees'],
  ['Salary credit', 'Income'],
  ['Freelance payment received', 'Income'],
  ['Interest credit', 'Income'],
  ['Refund from merchant', 'Income'],
  ['Transfer to savings', 'Transfer'],
  ['Credit card payment', 'Transfer'],
]

const VARIANTS = [
  (value: string) => value,
  (value: string) => `UPI/${value}@okhdfc`,
  (value: string) => `POS 411122223333 ${value} MUMBAI`,
  (value: string) => `${value} REF 998877665544 PVT LTD BANGALORE`,
]

export const LABELED_TRANSACTIONS: LabeledTransaction[] = BASE.flatMap(([description, expected]) =>
  VARIANTS.map((variant) => ({ description: variant(description), expected }))
)

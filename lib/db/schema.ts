import { pgTable, text, timestamp, boolean, numeric, date, jsonb, index, uniqueIndex, integer, bigint } from 'drizzle-orm/pg-core'

// --- Better Auth required tables -------------------------------------------
// Column names are camelCase to match Better Auth's defaults. Do not rename.

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('emailVerified').notNull().default(false),
  image: text('image'),
  currency: text('currency').default('USD'),
  onboardingCompleted: boolean('onboardingCompleted').notNull().default(false),
  plan: text('plan').notNull().default('free'),
  notificationPreferences: jsonb('notificationPreferences').default({ budgetAlerts: true, weeklySummary: true, aiInsights: false }),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

export const session = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: timestamp('expiresAt').notNull(),
  token: text('token').notNull().unique(),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
  ipAddress: text('ipAddress'),
  userAgent: text('userAgent'),
  userId: text('userId')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
})

export const account = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('accountId').notNull(),
  providerId: text('providerId').notNull(),
  userId: text('userId')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('accessToken'),
  refreshToken: text('refreshToken'),
  idToken: text('idToken'),
  accessTokenExpiresAt: timestamp('accessTokenExpiresAt'),
  refreshTokenExpiresAt: timestamp('refreshTokenExpiresAt'),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expiresAt').notNull(),
  createdAt: timestamp('createdAt').defaultNow(),
  updatedAt: timestamp('updatedAt').defaultNow(),
})

// --- App tables ------------------------------------------------------------

export const expense = pgTable('expense', {
  id: text('id').primaryKey(),
  userId: text('userId')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  householdId: text('householdId').references(() => household.id, { onDelete: 'set null' }),
  amount: numeric('amount').notNull(),
  category: text('category').notNull(),
  description: text('description'),
  date: date('date').notNull(),
  paymentMethod: text('paymentMethod').default('cash'),
  receipt: text('receipt'),
  importHash: text('importHash'),
  isRecurring: boolean('isRecurring').default(false),
  recurringFrequency: text('recurringFrequency'), // daily, weekly, monthly, yearly
  recurringEndDate: date('recurringEndDate'),
  // Soft-delete tombstone (Sprint 04): stale offline upserts must not resurrect deleted rows.
  deletedAt: timestamp('deletedAt'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
}, (table) => [
  index('expense_userId_date_idx').on(table.userId, table.date),
  index('expense_householdId_date_idx').on(table.householdId, table.date),
  index('expense_userId_category_idx').on(table.userId, table.category),
  index('expense_householdId_idx').on(table.householdId),
  uniqueIndex('expense_userId_importHash_unique').on(table.userId, table.importHash),
])

export const budget = pgTable('budget', {
  id: text('id').primaryKey(),
  userId: text('userId')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  category: text('category').notNull(),
  limit: numeric('limit').notNull(),
  spent: numeric('spent').default('0'),
  month: text('month').notNull(),
  alerts: boolean('alerts').default(true),
  deletedAt: timestamp('deletedAt'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
}, (table) => [
  index('budget_userId_month_idx').on(table.userId, table.month),
  uniqueIndex('budget_userId_category_month_unique').on(table.userId, table.category, table.month),
])

export const income = pgTable('income', {
  id: text('id').primaryKey(),
  userId: text('userId')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  amount: numeric('amount').notNull(),
  source: text('source').notNull(),
  date: date('date').notNull(),
  description: text('description'),
  importHash: text('importHash'),
  isRecurring: boolean('isRecurring').default(false),
  recurringFrequency: text('recurringFrequency'),
  recurringEndDate: date('recurringEndDate'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
}, (table) => [
  index('income_userId_date_idx').on(table.userId, table.date),
  uniqueIndex('income_userId_importHash_unique').on(table.userId, table.importHash),
])

// New: Financial goals
export const goal = pgTable('goal', {
  id: text('id').primaryKey(),
  userId: text('userId')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  targetAmount: numeric('targetAmount').notNull(),
  currentAmount: numeric('currentAmount').default('0'),
  deadline: date('deadline'),
  category: text('category'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
}, (table) => [
  index('goal_userId_idx').on(table.userId),
])

// New: user category correction rules (applied before keyword/AI matching)
export const categoryRule = pgTable('category_rule', {
  id: text('id').primaryKey(),
  userId: text('userId')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  merchantPattern: text('merchantPattern').notNull(),
  category: text('category').notNull(),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
}, (table) => [
  uniqueIndex('category_rule_userId_pattern_unique').on(table.userId, table.merchantPattern),
  index('category_rule_userId_idx').on(table.userId),
])

// New: detected recurring payment series
export const recurringSeries = pgTable('recurring_series', {
  id: text('id').primaryKey(),
  userId: text('userId')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  merchantPattern: text('merchantPattern').notNull(),
  category: text('category').notNull(),
  frequency: text('frequency').notNull(),
  averageAmount: numeric('averageAmount').notNull(),
  lastDate: date('lastDate').notNull(),
  nextExpectedDate: date('nextExpectedDate').notNull(),
  occurrences: integer('occurrences').notNull().default(0),
  // Sprint 06: amount cluster bucket so distinct amounts under one merchant coexist.
  amountBucket: integer('amountBucket').notNull().default(0),
  dismissedAt: timestamp('dismissedAt'),
  confidence: integer('confidence').notNull().default(0),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
}, (table) => [
  uniqueIndex('recurring_series_userid_pattern_freq_bucket_unique').on(table.userId, table.merchantPattern, table.frequency, table.amountBucket),
  index('recurring_series_userId_nextDate_idx').on(table.userId, table.nextExpectedDate),
])

// New: shared household budgets
export const household = pgTable('household', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  ownerId: text('ownerId')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  inviteCode: text('inviteCode').notNull().unique(),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

export const householdMember = pgTable('household_member', {
  id: text('id').primaryKey(),
  householdId: text('householdId').notNull().references(() => household.id, { onDelete: 'cascade' }),
  userId: text('userId')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  role: text('role').notNull().default('member'), // owner, member
  shareWeight: numeric('shareWeight').notNull().default('1'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
}, (table) => [
  uniqueIndex('household_member_household_user_unique').on(table.householdId, table.userId),
  index('household_member_userId_idx').on(table.userId),
])

export const householdBudget = pgTable('household_budget', {
  id: text('id').primaryKey(),
  householdId: text('householdId').notNull().references(() => household.id, { onDelete: 'cascade' }),
  category: text('category').notNull(),
  limit: numeric('limit').notNull(),
  month: text('month').notNull(),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
}, (table) => [
  uniqueIndex('household_budget_household_category_month_unique').on(table.householdId, table.category, table.month),
])

// Sprint 02: DB-backed fixed-window rate-limit counters (no Redis = Rs0).
export const rateLimit = pgTable('rate_limit', {
  key: text('key').primaryKey(),
  // bigint: window start is ms-epoch (> int4 range)
  windowStart: bigint('windowStart', { mode: 'number' }).notNull(),
  count: integer('count').notNull().default(0),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

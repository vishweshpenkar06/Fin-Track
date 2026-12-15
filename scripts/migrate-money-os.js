// Idempotent schema migration for the money-OS features.
// Run with: node scripts/migrate-money-os.js
const { Pool } = require('pg')
const fs = require('fs')
const path = require('path')

function loadEnv() {
  const envPath = path.join(__dirname, '..', '.env.local')
  const env = {}
  if (!fs.existsSync(envPath)) return env

  const content = fs.readFileSync(envPath, 'utf-8')
  content.split('\n').forEach((line) => {
    const [key, ...rest] = line.split('=')
    if (key && rest.length) env[key.trim()] = rest.join('=').trim().replace(/^['"]|['"]$/g, '')
  })
  return env
}

async function migrate() {
  const env = loadEnv()
  const connectionString = env.DATABASE_URL || process.env.DATABASE_URL
  if (!connectionString) throw new Error('DATABASE_URL is required')

  const pool = new Pool({ connectionString })

  try {
    await pool.query(`ALTER TABLE "user" ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT 'free'`)

    await pool.query('ALTER TABLE expense ADD COLUMN IF NOT EXISTS "importHash" text')
    await pool.query('ALTER TABLE expense ADD COLUMN IF NOT EXISTS "householdId" text')
    await pool.query('ALTER TABLE income ADD COLUMN IF NOT EXISTS "importHash" text')

    await pool.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS expense_userId_importHash_unique
      ON expense ("userId", "importHash")
    `)
    await pool.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS income_userId_importHash_unique
      ON income ("userId", "importHash")
    `)
    await pool.query(`
      CREATE INDEX IF NOT EXISTS expense_householdId_idx ON expense ("householdId")
    `)

    await pool.query(`
      CREATE TABLE IF NOT EXISTS category_rule (
        id text PRIMARY KEY,
        "userId" text NOT NULL,
        "merchantPattern" text NOT NULL,
        category text NOT NULL,
        "createdAt" timestamp NOT NULL DEFAULT NOW(),
        "updatedAt" timestamp NOT NULL DEFAULT NOW()
      )
    `)
    await pool.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS category_rule_userId_pattern_unique
      ON category_rule ("userId", "merchantPattern")
    `)
    await pool.query(`
      CREATE INDEX IF NOT EXISTS category_rule_userId_idx ON category_rule ("userId")
    `)

    await pool.query(`
      CREATE TABLE IF NOT EXISTS recurring_series (
        id text PRIMARY KEY,
        "userId" text NOT NULL,
        "merchantPattern" text NOT NULL,
        category text NOT NULL,
        frequency text NOT NULL,
        "averageAmount" numeric NOT NULL,
        "lastDate" date NOT NULL,
        "nextExpectedDate" date NOT NULL,
        occurrences integer NOT NULL DEFAULT 0,
        confidence integer NOT NULL DEFAULT 0,
        active boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT NOW(),
        "updatedAt" timestamp NOT NULL DEFAULT NOW()
      )
    `)
    await pool.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS recurring_series_userId_merchant_unique
      ON recurring_series ("userId", "merchantPattern")
    `)
    await pool.query(`
      CREATE INDEX IF NOT EXISTS recurring_series_userId_nextDate_idx
      ON recurring_series ("userId", "nextExpectedDate")
    `)

    await pool.query(`
      CREATE TABLE IF NOT EXISTS household (
        id text PRIMARY KEY,
        name text NOT NULL,
        "ownerId" text NOT NULL,
        "inviteCode" text NOT NULL UNIQUE,
        "createdAt" timestamp NOT NULL DEFAULT NOW(),
        "updatedAt" timestamp NOT NULL DEFAULT NOW()
      )
    `)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS household_member (
        id text PRIMARY KEY,
        "householdId" text NOT NULL REFERENCES household(id) ON DELETE CASCADE,
        "userId" text NOT NULL,
        role text NOT NULL DEFAULT 'member',
        "shareWeight" numeric NOT NULL DEFAULT '1',
        "createdAt" timestamp NOT NULL DEFAULT NOW()
      )
    `)
    await pool.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS household_member_household_user_unique
      ON household_member ("householdId", "userId")
    `)
    await pool.query(`
      CREATE INDEX IF NOT EXISTS household_member_userId_idx ON household_member ("userId")
    `)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS household_budget (
        id text PRIMARY KEY,
        "householdId" text NOT NULL REFERENCES household(id) ON DELETE CASCADE,
        category text NOT NULL,
        "limit" numeric NOT NULL,
        month text NOT NULL,
        "createdAt" timestamp NOT NULL DEFAULT NOW(),
        "updatedAt" timestamp NOT NULL DEFAULT NOW()
      )
    `)
    await pool.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS household_budget_household_category_month_unique
      ON household_budget ("householdId", category, month)
    `)

    // Sprint 01+ numbered migrations (scripts/migrations/*.sql), in order.
    const migrationsDir = path.join(__dirname, 'migrations')
    if (fs.existsSync(migrationsDir)) {
      const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()
      for (const file of files) {
        console.log(`Applying ${file} ...`)
        await pool.query(fs.readFileSync(path.join(migrationsDir, file), 'utf-8'))
      }
    }

    console.log('Money-OS schema migration complete.')
  } finally {
    await pool.end()
  }
}

migrate().catch((error) => {
  console.error('Migration failed:', error)
  process.exit(1)
})

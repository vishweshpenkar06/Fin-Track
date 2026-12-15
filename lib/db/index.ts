import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import * as schema from './schema'

// ponytail: don't throw at import time — `next build` imports every route, so
// a missing env var would fail the build even for pages that never query.
// pg connects lazily, so a placeholder lets the build pass; real queries
// against a misconfigured deploy still fail at connection time.
const connectionString =
  process.env.DATABASE_URL ?? 'postgresql://missing:missing@localhost:5432/missing_fintrack'

// Create pool with serverless-optimized settings
export const pool = new Pool({
  connectionString,
  // Optimize for serverless: reuse connections, shorter idle timeout
  max: 1, // Minimal connections in serverless
  idleTimeoutMillis: 30000,
})

export const db = drizzle(pool, { schema })

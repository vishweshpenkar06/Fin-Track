import { sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

/**
 * Sprint 08 health check: DB reachability only — no secrets, no user data.
 * 200 when the database answers, 503 otherwise.
 */
export async function GET() {
  try {
    await db.execute(sql`SELECT 1`)
    return NextResponse.json(
      {
        status: 'ok',
        db: 'up',
        commit: process.env.VERCEL_GIT_COMMIT_SHA ?? 'dev',
        timestamp: new Date().toISOString(),
      },
      { status: 200 }
    )
  } catch {
    return NextResponse.json(
      { status: 'degraded', db: 'down', timestamp: new Date().toISOString() },
      { status: 503 }
    )
  }
}

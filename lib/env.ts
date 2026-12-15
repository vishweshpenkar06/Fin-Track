/**
 * Fail-fast environment validation (Sprint 02 Task 2.3).
 * In production, missing required vars are a startup error naming the
 * variable — never a silent localhost fallback. Development stays lenient.
 */
export function assertRequiredEnv(): void {
  if (process.env.NODE_ENV !== 'production') return
  // `next build` imports every route to collect page data; env vars are a
  // runtime concern there (and may legitimately be injected per-environment
  // at deploy/run time). Fail fast at actual server boot, not during build.
  if (process.env.NEXT_PHASE === 'phase-production-build') return

  const required = ['DATABASE_URL', 'BETTER_AUTH_SECRET', 'BETTER_AUTH_URL', 'CRON_SECRET']
  const missing = required.filter((name) => !process.env[name]?.trim())
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables in production: ${missing.join(', ')}. ` +
        'See .env.example.'
    )
  }

  if ((process.env.BETTER_AUTH_SECRET ?? '').length < 32) {
    throw new Error(
      'BETTER_AUTH_SECRET must be at least 32 characters in production. ' +
        'Generate one with: openssl rand -base64 32'
    )
  }

  const pilotCode = process.env.PILOT_UPGRADE_CODE
  if (pilotCode && pilotCode.length < 16) {
    console.warn(
      'PILOT_UPGRADE_CODE is shorter than 16 characters; use a long random code in production.'
    )
  }
}

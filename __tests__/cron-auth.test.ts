import { describe, it, expect, vi, afterEach } from 'vitest'
import type { NextRequest } from 'next/server'
import { GET } from '@/app/api/cron/weekly-summary/route'
import { POST } from '@/app/api/cron/weekly-summary/test/route'

function fakeRequest(headers: Record<string, string>, body?: unknown): NextRequest {
  return {
    headers: new Headers(headers),
    json: async () => body ?? {},
  } as unknown as NextRequest
}

describe('Cron auth fail-closed (regression)', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('returns 503 when CRON_SECRET is unset (no Bearer-undefined bypass)', async () => {
    vi.stubEnv('CRON_SECRET', '')
    const res = await GET(fakeRequest({ authorization: 'Bearer undefined' }))
    expect(res.status).toBe(503)
  })

  it('test endpoint rejects empty body when secret unset', async () => {
    vi.stubEnv('CRON_SECRET', '')
    const res = await POST(fakeRequest({}, {}))
    expect(res.status).toBe(503)
  })

  it('returns 401 for wrong secret when configured', async () => {
    vi.stubEnv('CRON_SECRET', 'real-secret-123')
    const res = await GET(fakeRequest({ authorization: 'Bearer wrong' }))
    expect(res.status).toBe(401)
  })
})

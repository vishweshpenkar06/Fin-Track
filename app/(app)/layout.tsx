import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { user } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'
import AppShell from './app-shell'

/**
 * Server-side auth guard for all (app) routes (Sprint 02 Task 2.1).
 * Server actions already enforce getUserId(); this stops anonymous users
 * from even rendering the app shell (or seeing leftover local-first data).
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/login')
  const [row] = await db
    .select({ currency: user.currency })
    .from(user)
    .where(eq(user.id, session.user.id))
    .limit(1)
  return <AppShell currency={row?.currency ?? 'INR'}>{children}</AppShell>
}

import { NextResponse } from 'next/server'
import { pingDb } from '@/lib/supabase'

// Never cache — the cron must actually hit the database each run.
export const dynamic = 'force-dynamic'

// Daily Vercel cron (see vercel.json "crons") calls this to keep the
// free-tier Supabase project from auto-pausing after 7 days of inactivity.
export async function GET(req: Request) {
  // If CRON_SECRET is set, require Vercel's cron Bearer token. Enforce-only-if-set:
  // the keep-alive still works before the secret is added, and is protected once it is.
  const secret = process.env.CRON_SECRET
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 })
  }
  try {
    await pingDb()
    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('[keepalive] failed:', err)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
}

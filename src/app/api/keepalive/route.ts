import { NextResponse } from 'next/server'
import { pingDb } from '@/lib/supabase'

// Never cache — the cron must actually hit the database each run.
export const dynamic = 'force-dynamic'

// Daily Vercel cron (see vercel.json "crons") calls this to keep the
// free-tier Supabase project from auto-pausing after 7 days of inactivity.
export async function GET() {
  try {
    await pingDb()
    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('[keepalive] failed:', err)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
}

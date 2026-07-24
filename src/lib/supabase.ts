import { createClient } from '@supabase/supabase-js'

export type LeadFields = {
  first_name?: string
  last_name?: string
  email?: string
  phone?: string
  reason?: string
}

export type Session = {
  session_id: string
  step: number
  fields: LeadFields
  lang: 'en' | 'fr'
  notify_status: 'pending' | 'sent' | 'failed'
}

let _client: ReturnType<typeof createClient> | null = null

function getClient() {
  if (!_client) {
    _client = createClient(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )
  }
  return _client
}

export async function loadSession(sessionId: string): Promise<Session | null> {
  const { data, error } = await getClient()
    .from('sessions')
    .select('*')
    .eq('session_id', sessionId)
    .single()
  if (error) {
    // PGRST116 = row not found — normal for new sessions
    if (error.code === 'PGRST116') return null
    throw error
  }
  return data ?? null
}

export async function upsertSession(session: Session): Promise<void> {
  const { error } = await getClient()
    .from('sessions')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .upsert(session as any, { onConflict: 'session_id' })
  if (error) throw error
}

// Lightweight HEAD read used by the daily keep-alive cron to register activity
// so the free-tier Supabase project never auto-pauses after 7 idle days.
export async function pingDb(): Promise<void> {
  const { error } = await getClient()
    .from('sessions')
    .select('session_id', { head: true, count: 'exact' })
    .limit(1)
  if (error) throw error
}

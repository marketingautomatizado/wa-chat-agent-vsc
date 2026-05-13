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

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export async function loadSession(sessionId: string): Promise<Session | null> {
  const { data } = await supabase
    .from('sessions')
    .select('*')
    .eq('session_id', sessionId)
    .single()
  return data ?? null
}

export async function upsertSession(session: Session): Promise<void> {
  const { error } = await supabase
    .from('sessions')
    .upsert(session, { onConflict: 'session_id' })
  if (error) throw error
}

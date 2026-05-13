import { loadSession, upsertSession } from '@/lib/supabase'

jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: null }) }) }),
      upsert: async () => ({ error: null }),
    }),
  }),
}))

describe('supabase helpers', () => {
  it('loadSession returns null when not found', async () => {
    const result = await loadSession('non-existent-id')
    expect(result).toBeNull()
  })

  it('upsertSession resolves without error', async () => {
    await expect(upsertSession({
      session_id: 'test-id',
      step: 0,
      fields: {},
      lang: 'en',
      notify_status: 'pending',
    })).resolves.toBeUndefined()
  })
})

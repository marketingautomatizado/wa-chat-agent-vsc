// __tests__/api/chat.test.ts
import { POST } from '@/app/api/chat/route'
import { NextRequest } from 'next/server'

jest.mock('next/server', () => ({
  ...jest.requireActual('next/server'),
  NextResponse: jest.requireActual('next/server').NextResponse,
  after: (fn: () => void | Promise<void>) => { fn() },  // invoke synchronously
}))

jest.mock('@/lib/supabase', () => ({
  loadSession: jest.fn(),
  upsertSession: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('@/lib/gpt', () => ({
  extractField: jest.fn(),
  generateQaReply: jest.fn(),
  generateCompletionMessage: jest.fn().mockResolvedValue('Thanks! Do you need help with something else, or do you prefer to book a free 25-min call below?'),
}))

jest.mock('@/lib/notify', () => ({
  notifyLead: jest.fn().mockResolvedValue(undefined),
}))

import { loadSession, upsertSession } from '@/lib/supabase'
import { extractField, generateQaReply } from '@/lib/gpt'
import { notifyLead } from '@/lib/notify'

const mockLoadSession = loadSession as jest.Mock
const mockUpsertSession = upsertSession as jest.Mock
const mockExtractField = extractField as jest.Mock
const mockGenerateQaReply = generateQaReply as jest.Mock
const mockNotifyLead = notifyLead as jest.Mock

function makeRequest(body: object) {
  return new NextRequest('http://localhost:3000/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('POST /api/chat', () => {
  beforeEach(() => jest.clearAllMocks())

  it('creates new session and returns greeting on init', async () => {
    mockLoadSession.mockResolvedValue(null)
    const res = await POST(makeRequest({ session_id: 'abc', action: 'init', lang: 'en' }))
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(body.step_id).toBe('greeting')
    expect(body.complete).toBe(false)
    expect(mockUpsertSession).toHaveBeenCalled()
  })

  it('returns French greeting when lang is fr', async () => {
    mockLoadSession.mockResolvedValue(null)
    const res = await POST(makeRequest({ session_id: 'abc', action: 'init', lang: 'fr' }))
    const body = await res.json()
    expect(body.lang).toBe('fr')
    expect(body.reply).toMatch(/prénom/)
  })

  it('resumes existing session at correct step on init', async () => {
    mockLoadSession.mockResolvedValue({
      session_id: 'abc', step: 3, fields: { first_name: 'Marie', last_name: 'T', email: 'x@y.com' },
      lang: 'en', notify_status: 'pending',
    })
    const res = await POST(makeRequest({ session_id: 'abc', action: 'init', lang: 'en' }))
    const body = await res.json()
    expect(body.step_id).toBe('phone')
  })

  it('extracts valid field and advances step', async () => {
    mockLoadSession.mockResolvedValue({
      session_id: 'abc', step: 1, fields: {},
      lang: 'en', notify_status: 'pending',
    })
    mockExtractField.mockResolvedValue({ value: 'Marie', valid: true })
    const res = await POST(makeRequest({ session_id: 'abc', message: 'Marie' }))
    const body = await res.json()
    expect(body.step_id).toBe('last_name')
    expect(mockUpsertSession).toHaveBeenCalledWith(
      expect.objectContaining({ step: 2, fields: expect.objectContaining({ first_name: 'Marie' }) })
    )
  })

  it('returns reprompt when field extraction fails', async () => {
    mockLoadSession.mockResolvedValue({
      session_id: 'abc', step: 3, fields: {},
      lang: 'en', notify_status: 'pending',
    })
    mockExtractField.mockResolvedValue({ value: 'notanemail', valid: false })
    const res = await POST(makeRequest({ session_id: 'abc', message: 'notanemail' }))
    const body = await res.json()
    expect(body.step_id).toBe('email')
    expect(body.reply).toMatch(/valid email/i)
  })

  it('switches language on set_lang action', async () => {
    mockLoadSession.mockResolvedValue({
      session_id: 'abc', step: 2, fields: { first_name: 'Marie' },
      lang: 'en', notify_status: 'pending',
    })
    const res = await POST(makeRequest({ session_id: 'abc', action: 'set_lang', lang: 'fr' }))
    const body = await res.json()
    expect(body.lang).toBe('fr')
    expect(mockUpsertSession).toHaveBeenCalledWith(
      expect.objectContaining({ lang: 'fr' })
    )
  })

  it('returns complete=true and calendly_url after last field', async () => {
    mockLoadSession.mockResolvedValue({
      session_id: 'abc', step: 5,
      fields: { first_name: 'Marie', last_name: 'T', email: 'marie@t.com', phone: '5145550000' },
      lang: 'en', notify_status: 'pending',
    })
    mockExtractField.mockResolvedValue({ value: 'Automate HubSpot', valid: true })
    process.env.CALENDLY_URL = 'https://calendly.com/test/25min'
    const res = await POST(makeRequest({ session_id: 'abc', message: 'Automate HubSpot' }))
    const body = await res.json()
    expect(body.complete).toBe(true)
    expect(body.calendly_url).toContain('calendly.com')
    expect(body.calendly_url).toContain('marie%40t.com')
    expect(mockNotifyLead).toHaveBeenCalledWith('abc')
  })

  it('routes to Q&A mode when session is already complete', async () => {
    mockLoadSession.mockResolvedValue({
      session_id: 'abc', step: 6,
      fields: { first_name: 'Marie', last_name: 'T', email: 'marie@t.com', phone: '514', reason: 'HubSpot' },
      lang: 'en', notify_status: 'sent',
    })
    mockGenerateQaReply.mockResolvedValue('Yes, we support Make.com.')
    const res = await POST(makeRequest({
      session_id: 'abc', message: 'Do you support Make?',
      history: [{ role: 'user', content: 'hello' }],
    }))
    const body = await res.json()
    expect(body.reply).toBe('Yes, we support Make.com.')
    expect(body.complete).toBe(true)
  })
})

import { POST } from '@/app/api/notify/route'
import { NextRequest } from 'next/server'

jest.mock('@/lib/notify', () => ({
  notifyLead: jest.fn().mockResolvedValue(undefined),
}))

import { notifyLead } from '@/lib/notify'
const mockNotifyLead = notifyLead as jest.Mock

function makeRequest(body: object, secret = 'test-secret') {
  return new NextRequest('http://localhost:3000/api/notify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${secret}`,
    },
    body: JSON.stringify(body),
  })
}

describe('POST /api/notify', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    process.env.WEBHOOK_SECRET = 'test-secret'
  })

  it('returns 401 when Authorization header is missing', async () => {
    const req = new NextRequest('http://localhost:3000/api/notify', {
      method: 'POST',
      body: JSON.stringify({ session_id: 'abc' }),
    })
    const res = await POST(req)
    expect(res.status).toBe(401)
  })

  it('returns 401 for wrong secret', async () => {
    const res = await POST(makeRequest({ session_id: 'abc' }, 'wrong-secret'))
    expect(res.status).toBe(401)
  })

  it('returns 400 when session_id is missing', async () => {
    const res = await POST(makeRequest({}))
    expect(res.status).toBe(400)
  })

  it('calls notifyLead and returns 200 on success', async () => {
    const res = await POST(makeRequest({ session_id: 'abc-123' }))
    expect(res.status).toBe(200)
    expect(mockNotifyLead).toHaveBeenCalledWith('abc-123')
  })

  it('returns 500 when notifyLead throws', async () => {
    mockNotifyLead.mockRejectedValueOnce(new Error('email failed'))
    const res = await POST(makeRequest({ session_id: 'abc' }))
    expect(res.status).toBe(500)
  })
})

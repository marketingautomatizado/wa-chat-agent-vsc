jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: null }) }) }),
      upsert: async () => ({ error: null }),
    }),
  }),
}))

jest.mock('nodemailer', () => ({
  createTransport: () => ({ sendMail: jest.fn() }),
}))

jest.mock('googleapis', () => ({
  google: {
    auth: { GoogleAuth: jest.fn() },
    sheets: jest.fn(),
  },
}))

import { withRetry } from '@/lib/notify'

describe('withRetry', () => {
  it('returns value on first success', async () => {
    const fn = jest.fn().mockResolvedValue('ok')
    const result = await withRetry(fn)
    expect(result).toBe('ok')
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('retries on failure and returns on eventual success', async () => {
    const fn = jest.fn()
      .mockRejectedValueOnce(new Error('fail'))
      .mockRejectedValueOnce(new Error('fail'))
      .mockResolvedValue('ok')
    const result = await withRetry(fn, 3, 0) // 0ms delay for tests
    expect(result).toBe('ok')
    expect(fn).toHaveBeenCalledTimes(3)
  })

  it('throws after exhausting all retries', async () => {
    const fn = jest.fn().mockRejectedValue(new Error('always fails'))
    await expect(withRetry(fn, 3, 0)).rejects.toThrow('always fails')
    expect(fn).toHaveBeenCalledTimes(4) // 1 initial + 3 retries
  })
})

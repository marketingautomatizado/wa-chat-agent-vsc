import { extractField, generateQaReply } from '@/lib/gpt'

// mockCreate must be declared before any jest.mock factories reference it via closure.
// jest.mock is hoisted to the top of the file by babel-jest/ts-jest, so we use
// a module-level object that is mutated per-test instead of a bare jest.fn().
const mockCreate = jest.fn()

jest.mock('openai', () => {
  // Capture the outer mockCreate via a getter so hoisting doesn't matter.
  const mod = {
    __esModule: true,
    default: class MockOpenAI {
      chat = { completions: { create: (...args: unknown[]) => mockCreate(...args) } }
    },
  }
  return mod
})

jest.mock('fs', () => ({
  readFileSync: (path: string) => {
    if (path.includes('agent.json')) return JSON.stringify({ model: 'gpt-4o', temperature: 0.7, max_tokens: 512 })
    return 'You are a helpful assistant.'
  },
}))

describe('extractField', () => {
  it('returns value and valid:true when GPT returns valid JSON', async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [{ message: { content: '{"value":"Marie","valid":true}' } }],
    })
    const result = await extractField('first_name', 'My name is Marie')
    expect(result).toEqual({ value: 'Marie', valid: true })
  })

  it('returns valid:false and empty string when GPT returns invalid:false', async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [{ message: { content: '{"value":"","valid":false}' } }],
    })
    const result = await extractField('email', 'I prefer not to say')
    expect(result.valid).toBe(false)
  })

  it('returns valid:false when GPT response is unparseable JSON', async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [{ message: { content: 'not json at all' } }],
    })
    const result = await extractField('email', 'hello')
    expect(result.valid).toBe(false)
  })
})

describe('generateQaReply', () => {
  it('returns the GPT response string', async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [{ message: { content: 'We support Make.com and Zapier.' } }],
    })
    const result = await generateQaReply('en', 'Do you work with Make.com?', [])
    expect(result).toBe('We support Make.com and Zapier.')
  })
})

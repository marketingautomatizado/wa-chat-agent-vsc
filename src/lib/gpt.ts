import OpenAI from 'openai'
import { readFileSync } from 'fs'
import { join } from 'path'

let _openai: OpenAI | null = null
function getOpenAI() {
  if (!_openai) _openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  return _openai
}

function readConfig() {
  return JSON.parse(readFileSync(join(process.cwd(), 'config/agent.json'), 'utf-8'))
}

function readSystemPrompt(lang: 'en' | 'fr'): string {
  return readFileSync(join(process.cwd(), `prompts/system-${lang}.md`), 'utf-8')
}

export async function extractField(
  field: string,
  userMessage: string
): Promise<{ value: string; valid: boolean }> {
  const config = readConfig()
  const completion = await getOpenAI().chat.completions.create({
    model: config.model,
    temperature: 0,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: `Extract the "${field}" from the user message. Return only JSON: {"value": "<extracted>", "valid": true}. If the field cannot be extracted or is clearly invalid, return {"value": "", "valid": false}.`,
      },
      { role: 'user', content: userMessage },
    ],
  })
  try {
    const parsed = JSON.parse(completion.choices[0].message.content ?? '{}')
    return {
      value: String(parsed.value ?? ''),
      valid: Boolean(parsed.valid),
    }
  } catch {
    return { value: '', valid: false }
  }
}

export async function generateQaReply(
  lang: 'en' | 'fr',
  userMessage: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>
): Promise<string> {
  const config = readConfig()
  const completion = await getOpenAI().chat.completions.create({
    model: config.model,
    temperature: config.temperature,
    max_tokens: config.max_tokens,
    messages: [
      { role: 'system', content: readSystemPrompt(lang) },
      ...history,
      { role: 'user', content: userMessage },
    ],
  })
  return completion.choices[0].message.content ?? ''
}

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

const FIELD_DESCRIPTIONS: Record<string, string> = {
  first_name: "the person's name — could be just a first name, or their full name (first + last) if they gave it that way. Return exactly what they provided, including a surname if present.",
  last_name: "the person's last name (family name / surname)",
  email: "an email address",
  phone: "a phone number",
  reason: "the reason or topic the person is reaching out about",
}

// Reason is intentionally lenient — visitors often describe their need as a question.
const LENIENT_FIELDS = new Set(['reason'])

// Phone is optional — user can skip. Empty string is treated as a valid skip.
const OPTIONAL_FIELDS = new Set(['phone'])

export async function extractField(
  field: string,
  userMessage: string
): Promise<{ value: string; valid: boolean }> {
  const config = readConfig()
  const description = FIELD_DESCRIPTIONS[field] ?? field
  const completion = await getOpenAI().chat.completions.create({
    model: config.model,
    temperature: 0,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: LENIENT_FIELDS.has(field)
          ? `You extract ${description} from a user message. Treat the message as a description of what they want help with — it may be phrased as a question, a sentence fragment, or a topic. Be generous and capture the gist.

Return {"value":"","valid":false} only if:
- The message is empty or meaningless gibberish
- The user explicitly refuses ("I don't want to say", "skip", etc.)

Otherwise return {"value":"<summary or verbatim message>","valid":true}. The extracted value should preserve the user's intent in 1–2 short sentences. Return JSON only.`
          : OPTIONAL_FIELDS.has(field)
          ? `You extract ${description} from a user message. The field is OPTIONAL — the user can enter anything or skip.

ALWAYS return {"value":"<extracted>","valid":true}. Never return valid:false.

- If the message contains a plausible ${description}, set "value" to the extracted ${description}.
- If the message is a skip phrase ("skip", "passer", "no", "none", "I'd rather not", "later"), set "value" to "".
- For any other input (gibberish, off-topic, partial digits, etc.), set "value" to "" as well.

Return JSON only.`
          : `You extract ${description} from a user message. The user is being asked for ${description} on a contact form. Their message should be a direct answer to that question.

Rules — return {"value":"","valid":false} when:
- The message is a question (contains "?" or asks for information about services, pricing, products, etc.)
- The message refuses or deflects ("I don't want to share", "later", "skip", etc.)
- The message is about a different topic entirely
- The value cannot plausibly be ${description}

Return {"value":"<extracted>","valid":true} only when the message is a direct answer that plausibly is ${description}. Single-word answers are OK if plausible.

Return JSON only.`,
      },
      { role: 'user', content: userMessage },
    ],
  })
  const raw = completion.choices[0].message.content ?? '{}'
  try {
    const parsed = JSON.parse(raw)
    const result = {
      value: String(parsed.value ?? ''),
      valid: Boolean(parsed.valid),
    }
    console.log(`[extractField] field=${field} input="${userMessage}" → ${JSON.stringify(result)}`)
    return result
  } catch {
    console.log(`[extractField] field=${field} input="${userMessage}" → parse error, raw="${raw}"`)
    return { value: '', valid: false }
  }
}

export async function generateCompletionMessage(
  lang: 'en' | 'fr',
  reason: string
): Promise<string> {
  const config = readConfig()
  const systemPrompt = readSystemPrompt(lang)
  const instructions = lang === 'fr'
    ? `Le visiteur vient de compléter le formulaire de contact. Voici ce qu'il a dit qu'il cherche :
"${reason}"

Formate ta réponse EXACTEMENT comme suit :
1. Commence par "Merci !"
2. Si la raison ci-dessus ressemble à une question ou décrit un besoin de service précis, ajoute UNE phrase de réponse utile basée sur les services. Sinon, saute cette partie.
3. Termine par exactement cette phrase : "Avez-vous besoin d'aide avec autre chose, ou préférez-vous réserver un appel gratuit de 25 minutes ci-dessous ?"

Maximum 3 phrases au total. Ne mentionne pas d'URL — un bouton de réservation apparaîtra automatiquement.`
    : `The visitor just completed the contact form. Here is what they said they're looking for:
"${reason}"

Format your response EXACTLY like this:
1. Start with "Thanks!"
2. If the reason above looks like a question or describes a specific service need, add ONE helpful sentence answering it based on the services. Otherwise skip this part.
3. End with exactly this sentence: "Do you need help with something else, or do you prefer to book a free 25-min call below?"

Maximum 3 sentences total. Do not paste any URL — a booking button will appear automatically.`

  const completion = await getOpenAI().chat.completions.create({
    model: config.model,
    temperature: config.temperature,
    max_tokens: config.max_tokens,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: instructions },
    ],
  })
  return completion.choices[0].message.content ?? ''
}

export async function generateQaReply(
  lang: 'en' | 'fr',
  userMessage: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  calendlyUrl?: string
): Promise<string> {
  const config = readConfig()
  let systemContent = readSystemPrompt(lang)
  if (calendlyUrl) {
    const bookingNote = lang === 'fr'
      ? `\n\n## Bouton de réservation\nQuand le visiteur demande à réserver un appel ou veut le lien : NE COLLE PAS l'URL dans ta réponse. Dis simplement une courte phrase comme « Bien sûr, vous pouvez réserver ci-dessous. » et termine ta réponse par le marqueur exact : [BOOK_CALL]\nLe marqueur affichera automatiquement un bouton de réservation pour le visiteur.`
      : `\n\n## Booking button\nWhen the visitor asks to book a call or wants the link: DO NOT paste the URL in your reply. Just say a short sentence like "Sure, you can book below." and end your reply with the exact marker: [BOOK_CALL]\nThe marker will automatically render a booking button for the visitor.`
    systemContent += bookingNote
  }
  const completion = await getOpenAI().chat.completions.create({
    model: config.model,
    temperature: config.temperature,
    max_tokens: config.max_tokens,
    messages: [
      { role: 'system', content: systemContent },
      ...history,
      { role: 'user', content: userMessage },
    ],
  })
  return completion.choices[0].message.content ?? ''
}

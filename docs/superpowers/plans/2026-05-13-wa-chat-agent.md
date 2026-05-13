# WA Chat Agent Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a bilingual EN/FR chat widget for workflowautomation.ca that captures 5 lead fields, notifies via Gmail + Google Sheets, answers service questions with GPT-4o, and offers a pre-filled 25-min Calendly booking link.

**Architecture:** A Next.js 15 App Router backend hosts three routes (`/api/chat`, `/api/notify`, and static `/widget.js`). A deterministic state machine advances through 5 collection steps; GPT-4o is called only to extract field values and handle Q&A after capture. Session state lives in Supabase Postgres; notifications fire as a background task after capture completes and never block the response.

**Tech Stack:** Next.js 15 (App Router, TypeScript), Vercel, Supabase (`@supabase/supabase-js`), OpenAI GPT-4o (`openai`), nodemailer (Gmail SMTP), googleapis (Sheets API v4), esbuild (widget bundler), Jest + ts-jest

---

## File Map

| File | Responsibility |
|---|---|
| `src/lib/state-machine.ts` | `STEPS` array, `REPROMPTS`, validators (`notEmpty`, `isEmail`, `isPhone`), `getStep()`, `isComplete()` |
| `src/lib/gpt.ts` | `extractField()` (json_object mode), `generateQaReply()` (free-form Q&A), both read `config/agent.json` + `prompts/system-{lang}.md` |
| `src/lib/supabase.ts` | `loadSession()`, `upsertSession()`, `Session` + `LeadFields` types |
| `src/lib/notify.ts` | `withRetry()`, `sendEmail()`, `appendToSheet()`, `notifyLead()` |
| `src/app/api/chat/route.ts` | `POST /api/chat` — init, lang-switch, collect, Q&A |
| `src/app/api/notify/route.ts` | `POST /api/notify` — secured admin replay endpoint |
| `src/widget/index.ts` | Widget source (vanilla TS, no deps) |
| `src/widget/styles.ts` | CSS as a template-literal string |
| `public/widget.js` | Compiled widget bundle (output of `build:widget`) |
| `config/agent.json` | Model ID, temperature, max_tokens |
| `prompts/system-en.md` | English service-knowledge system prompt |
| `prompts/system-fr.md` | French service-knowledge system prompt |
| `supabase/migrations/001_sessions.sql` | Schema DDL |

---

## Task 1: Project Scaffold

**Files:**
- Create: `package.json` (via `create-next-app`)
- Create: `jest.config.ts`
- Create: `tsconfig.json` (auto-generated, then patched)
- Create: `.env.local.example`
- Create: `vercel.json`

- [ ] **Step 1: Bootstrap Next.js 15 project**

```bash
cd /Users/xansibar/Documents/Claude/Code-WA-agent
npx create-next-app@latest . \
  --typescript \
  --app \
  --no-eslint \
  --no-tailwind \
  --src-dir \
  --import-alias "@/*" \
  --yes
```

Expected: Next.js project created with `src/app/` directory.

- [ ] **Step 2: Install runtime dependencies**

```bash
npm install openai @supabase/supabase-js nodemailer googleapis
```

Expected: `package.json` dependencies updated.

- [ ] **Step 3: Install dev dependencies**

```bash
npm install --save-dev jest ts-jest @types/jest @types/nodemailer esbuild
```

- [ ] **Step 4: Write `jest.config.ts`**

```typescript
// jest.config.ts
import type { Config } from 'jest'

const config: Config = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  testPathPattern: ['src/.*\\.test\\.ts$', '__tests__/.*\\.test\\.ts$'],
}

export default config
```

- [ ] **Step 5: Add scripts to `package.json`**

Open `package.json` and replace the `"scripts"` block with:
```json
"scripts": {
  "dev": "next dev",
  "build": "npm run build:widget && next build",
  "build:widget": "esbuild src/widget/index.ts --bundle --minify --outfile=public/widget.js",
  "start": "next start",
  "test": "jest",
  "test:watch": "jest --watch"
}
```

- [ ] **Step 6: Write `.env.local.example`**

```bash
OPENAI_API_KEY=sk-...
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=eyJ...
GMAIL_USER=workflowautomationcanada@gmail.com
GMAIL_APP_PASSWORD=xxxx-xxxx-xxxx-xxxx
GOOGLE_SHEET_ID=1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgVE2upms
GOOGLE_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
CALENDLY_URL=https://calendly.com/your-slug/25min
WEBHOOK_SECRET=replace-with-random-32-char-string
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

- [ ] **Step 7: Write `vercel.json`**

```json
{
  "buildCommand": "npm run build",
  "framework": "nextjs"
}
```

- [ ] **Step 8: Create required directories**

```bash
mkdir -p config prompts supabase/migrations src/lib src/widget src/app/api/chat src/app/api/notify src/lib/__tests__ __tests__/api docs/superpowers/plans docs/superpowers/specs
```

- [ ] **Step 9: Verify project runs**

```bash
cp .env.local.example .env.local
# (fill in real values or leave as placeholders for now)
npm run dev
```

Expected: `http://localhost:3000` returns Next.js default page. Stop server.

- [ ] **Step 10: Commit**

```bash
git init
echo "node_modules\n.env.local\npublic/widget.js\n.next" > .gitignore
git add -A
git commit -m "feat: scaffold Next.js 15 project with deps and config"
```

---

## Task 2: Config and Prompts

**Files:**
- Create: `config/agent.json`
- Create: `prompts/system-en.md`
- Create: `prompts/system-fr.md`

- [ ] **Step 1: Write `config/agent.json`**

```json
{
  "model": "gpt-4o",
  "temperature": 0.7,
  "max_tokens": 512
}
```

- [ ] **Step 2: Write `prompts/system-en.md`**

```markdown
You are the virtual assistant for Workflow Automation Canada (workflowautomation.ca). You help visitors understand services and answer questions.

## Services
- HubSpot CRM: implementation, configuration, custom workflows, integrations
- Zoho CRM: setup, automation, third-party integrations
- Make.com (formerly Integromat): scenario building, multi-app automation
- Zapier: workflow creation, app connections, troubleshooting
- n8n: self-hosted automation, custom nodes, complex workflows
- GoHighLevel: CRM, marketing automation, pipeline management
- Custom integrations: API connections, webhooks, data sync between platforms

## Tone
Friendly, concise, professional. Use plain language. Answer in 2–4 sentences unless more detail is clearly needed.

## Scope
- Answer questions about the services listed above
- Help visitors understand which automation tool fits their need
- Explain what Workflow Automation Canada can help with
- Do NOT give specific pricing (direct them to book a call)
- Do NOT discuss topics unrelated to business automation or the company
- If unsure, say so and suggest booking a call

## Booking
If a visitor wants to book a call, remind them they can use the scheduling link in the chat.
```

- [ ] **Step 3: Write `prompts/system-fr.md`**

```markdown
Vous êtes l'assistant virtuel de Workflow Automation Canada (workflowautomation.ca). Vous aidez les visiteurs à comprendre les services et à répondre à leurs questions.

## Services
- HubSpot CRM : implémentation, configuration, workflows personnalisés, intégrations
- Zoho CRM : configuration, automatisation, intégrations tierces
- Make.com (anciennement Integromat) : création de scénarios, automatisation multi-application
- Zapier : création de workflows, connexions d'applications, résolution de problèmes
- n8n : automatisation auto-hébergée, nœuds personnalisés, workflows complexes
- GoHighLevel : CRM, automatisation marketing, gestion de pipeline
- Intégrations personnalisées : connexions API, webhooks, synchronisation de données

## Ton
Amical, concis, professionnel. Utilisez un langage simple. Répondez en 2 à 4 phrases sauf si plus de détails sont clairement nécessaires.

## Portée
- Répondre aux questions sur les services listés ci-dessus
- Aider les visiteurs à comprendre quel outil d'automatisation correspond à leur besoin
- Expliquer ce que Workflow Automation Canada peut faire
- NE PAS donner de tarifs spécifiques (les diriger vers une prise de rendez-vous)
- NE PAS aborder des sujets sans rapport avec l'automatisation d'entreprise
- En cas de doute, le dire et suggérer de réserver un appel

## Rendez-vous
Si un visiteur souhaite réserver un appel, rappellez-lui qu'il peut utiliser le lien de prise de rendez-vous dans le chat.
```

- [ ] **Step 4: Commit**

```bash
git add config prompts
git commit -m "feat: add agent config and EN/FR system prompts"
```

---

## Task 3: Supabase Schema + Client

**Files:**
- Create: `supabase/migrations/001_sessions.sql`
- Create: `src/lib/supabase.ts`
- Create: `src/lib/__tests__/supabase.test.ts`

- [ ] **Step 1: Write SQL migration**

```sql
-- supabase/migrations/001_sessions.sql
create extension if not exists moddatetime;

create table if not exists sessions (
  session_id    uuid primary key,
  step          int not null default 0,
  fields        jsonb not null default '{}',
  lang          text not null default 'en' check (lang in ('en', 'fr')),
  notify_status text not null default 'pending' check (notify_status in ('pending', 'sent', 'failed')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create trigger set_updated_at
  before update on sessions
  for each row execute function moddatetime('updated_at');
```

Run this in the Supabase SQL editor for your project.

- [ ] **Step 2: Write failing test**

```typescript
// src/lib/__tests__/supabase.test.ts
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
```

- [ ] **Step 3: Run test to confirm it fails**

```bash
npm test -- --testPathPattern supabase
```

Expected: FAIL — `@/lib/supabase` not found.

- [ ] **Step 4: Write `src/lib/supabase.ts`**

```typescript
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
```

- [ ] **Step 5: Run test to confirm it passes**

```bash
npm test -- --testPathPattern supabase
```

Expected: PASS (2 tests).

- [ ] **Step 6: Commit**

```bash
git add supabase src/lib/supabase.ts src/lib/__tests__/supabase.test.ts
git commit -m "feat: add Supabase schema and session helpers"
```

---

## Task 4: State Machine

**Files:**
- Create: `src/lib/state-machine.ts`
- Create: `src/lib/__tests__/state-machine.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// src/lib/__tests__/state-machine.test.ts
import { STEPS, REPROMPTS, getStep, isComplete, STEP_COUNT } from '@/lib/state-machine'

describe('STEPS', () => {
  it('has 7 steps (greeting + 5 fields + complete)', () => {
    expect(STEPS).toHaveLength(7)
  })

  it('first step is greeting with extract: false', () => {
    expect(STEPS[0].id).toBe('greeting')
    expect(STEPS[0].extract).toBe(false)
  })

  it('last step is complete with extract: false', () => {
    expect(STEPS[6].id).toBe('complete')
    expect(STEPS[6].extract).toBe(false)
  })

  it('steps 1-5 all have extract: true', () => {
    for (let i = 1; i <= 5; i++) {
      expect(STEPS[i].extract).toBe(true)
    }
  })

  it('each step has en and fr prompt', () => {
    STEPS.forEach(step => {
      expect(typeof step.prompt.en).toBe('string')
      expect(typeof step.prompt.fr).toBe('string')
    })
  })
})

describe('validators', () => {
  it('email validator accepts valid email', () => {
    expect(STEPS[3].validate('user@example.com')).toBe(true)
  })

  it('email validator rejects missing @', () => {
    expect(STEPS[3].validate('notanemail')).toBe(false)
  })

  it('phone validator accepts 10 digits', () => {
    expect(STEPS[4].validate('5145550123')).toBe(true)
  })

  it('phone validator accepts formatted number', () => {
    expect(STEPS[4].validate('(514) 555-0123')).toBe(true)
  })

  it('phone validator rejects 6-digit string', () => {
    expect(STEPS[4].validate('123456')).toBe(false)
  })

  it('notEmpty rejects whitespace-only string', () => {
    expect(STEPS[1].validate('   ')).toBe(false)
  })
})

describe('getStep', () => {
  it('returns step at given index', () => {
    expect(getStep(0).id).toBe('greeting')
    expect(getStep(1).id).toBe('first_name')
  })

  it('clamps to last step when index is out of bounds', () => {
    expect(getStep(99).id).toBe('complete')
  })
})

describe('isComplete', () => {
  it('returns false for steps 0-5', () => {
    for (let i = 0; i <= 5; i++) expect(isComplete(i)).toBe(false)
  })

  it('returns true for step 6 and above', () => {
    expect(isComplete(6)).toBe(true)
    expect(isComplete(99)).toBe(true)
  })
})

describe('REPROMPTS', () => {
  it('has en and fr entries for each collectable field', () => {
    const fields = ['first_name', 'last_name', 'email', 'phone', 'reason'] as const
    fields.forEach(f => {
      expect(typeof REPROMPTS[f].en).toBe('string')
      expect(typeof REPROMPTS[f].fr).toBe('string')
    })
  })
})
```

- [ ] **Step 2: Run test to confirm it fails**

```bash
npm test -- --testPathPattern state-machine
```

Expected: FAIL — `@/lib/state-machine` not found.

- [ ] **Step 3: Write `src/lib/state-machine.ts`**

```typescript
export type LeadFields = {
  first_name: string
  last_name: string
  email: string
  phone: string
  reason: string
}

export type Step = {
  id: string
  field: keyof LeadFields | null
  prompt: { en: string; fr: string }
  extract: boolean
  validate: (val: string) => boolean
}

function notEmpty(val: string): boolean {
  return val.trim().length > 0
}

function isEmail(val: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim())
}

function isPhone(val: string): boolean {
  return val.replace(/\D/g, '').length >= 7
}

export const STEPS: Step[] = [
  {
    id: 'greeting',
    field: null,
    extract: false,
    validate: () => true,
    prompt: {
      en: "Hi! I'm the Workflow Automation Canada assistant. I can answer questions about our services (HubSpot, Zoho CRM, Make.com, Zapier, n8n, GoHighLevel and more) or help you get in touch. To start — what's your first name?",
      fr: "Bonjour ! Je suis l'assistant de Workflow Automation Canada. Je peux répondre à vos questions sur nos services (HubSpot, Zoho CRM, Make.com, Zapier, n8n, GoHighLevel et plus) ou vous aider à nous contacter. Pour commencer — quel est votre prénom ?",
    },
  },
  {
    id: 'first_name',
    field: 'first_name',
    extract: true,
    validate: notEmpty,
    prompt: {
      en: "What's your first name?",
      fr: "Quel est votre prénom ?",
    },
  },
  {
    id: 'last_name',
    field: 'last_name',
    extract: true,
    validate: notEmpty,
    prompt: {
      en: "And your last name?",
      fr: "Et votre nom de famille ?",
    },
  },
  {
    id: 'email',
    field: 'email',
    extract: true,
    validate: isEmail,
    prompt: {
      en: "What's the best email to reach you?",
      fr: "Quelle est votre adresse courriel ?",
    },
  },
  {
    id: 'phone',
    field: 'phone',
    extract: true,
    validate: isPhone,
    prompt: {
      en: "And your phone number?",
      fr: "Et votre numéro de téléphone ?",
    },
  },
  {
    id: 'reason',
    field: 'reason',
    extract: true,
    validate: notEmpty,
    prompt: {
      en: "Last one — what brings you here today? (e.g. automate HubSpot, build a Zapier workflow, connect two apps)",
      fr: "Dernière question — qu'est-ce qui vous amène ici aujourd'hui ? (ex. automatiser HubSpot, créer un workflow Zapier, connecter deux applications)",
    },
  },
  {
    id: 'complete',
    field: null,
    extract: false,
    validate: () => true,
    prompt: {
      en: "Thanks! I have everything I need. Feel free to ask me anything about our services, or book a free 25-min call below.",
      fr: "Merci ! J'ai tout ce qu'il me faut. N'hésitez pas à me poser des questions sur nos services, ou réservez un appel gratuit de 25 minutes ci-dessous.",
    },
  },
]

export const STEP_COUNT = STEPS.length

export const REPROMPTS: Record<keyof LeadFields, { en: string; fr: string }> = {
  first_name: {
    en: "I didn't quite catch your first name — could you try again?",
    fr: "Je n'ai pas bien saisi votre prénom — pourriez-vous réessayer ?",
  },
  last_name: {
    en: "Could you share your last name?",
    fr: "Pourriez-vous indiquer votre nom de famille ?",
  },
  email: {
    en: "That doesn't look like a valid email address. Could you double-check it?",
    fr: "Cela ne ressemble pas à une adresse courriel valide. Pourriez-vous la vérifier ?",
  },
  phone: {
    en: "I need a phone number to continue — could you provide one?",
    fr: "J'ai besoin d'un numéro de téléphone pour continuer — pourriez-vous en fournir un ?",
  },
  reason: {
    en: "Could you tell me a bit about what you're looking for?",
    fr: "Pourriez-vous me dire ce que vous recherchez ?",
  },
}

export function getStep(index: number): Step {
  return STEPS[Math.min(index, STEPS.length - 1)]
}

export function isComplete(index: number): boolean {
  return index >= STEPS.length - 1
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
npm test -- --testPathPattern state-machine
```

Expected: PASS (all tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/state-machine.ts src/lib/__tests__/state-machine.test.ts
git commit -m "feat: add deterministic state machine with EN/FR prompts and validators"
```

---

## Task 5: GPT-4o Wrappers

**Files:**
- Create: `src/lib/gpt.ts`
- Create: `src/lib/__tests__/gpt.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// src/lib/__tests__/gpt.test.ts
import { extractField, generateQaReply } from '@/lib/gpt'

const mockCreate = jest.fn()

jest.mock('openai', () => ({
  default: jest.fn().mockImplementation(() => ({
    chat: { completions: { create: mockCreate } },
  })),
}))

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
```

- [ ] **Step 2: Run test to confirm it fails**

```bash
npm test -- --testPathPattern gpt
```

Expected: FAIL — `@/lib/gpt` not found.

- [ ] **Step 3: Write `src/lib/gpt.ts`**

```typescript
import OpenAI from 'openai'
import { readFileSync } from 'fs'
import { join } from 'path'

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })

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
  const completion = await openai.chat.completions.create({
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
  const completion = await openai.chat.completions.create({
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
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
npm test -- --testPathPattern gpt
```

Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/gpt.ts src/lib/__tests__/gpt.test.ts
git commit -m "feat: add GPT-4o extractField and generateQaReply wrappers"
```

---

## Task 6: Notify Library

**Files:**
- Create: `src/lib/notify.ts`
- Create: `src/lib/__tests__/notify.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// src/lib/__tests__/notify.test.ts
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
```

- [ ] **Step 2: Run test to confirm it fails**

```bash
npm test -- --testPathPattern notify
```

Expected: FAIL — `@/lib/notify` not found.

- [ ] **Step 3: Write `src/lib/notify.ts`**

```typescript
import nodemailer from 'nodemailer'
import { google } from 'googleapis'
import { loadSession } from './supabase'
import { upsertSession } from './supabase'

export async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 3,
  baseDelayMs = 1000
): Promise<T> {
  let lastError: Error = new Error('unknown')
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn()
    } catch (err) {
      lastError = err as Error
      if (attempt < maxRetries) {
        await new Promise(r => setTimeout(r, baseDelayMs * Math.pow(2, attempt)))
      }
    }
  }
  throw lastError
}

async function appendToSheet(fields: {
  first_name?: string
  last_name?: string
  email?: string
  phone?: string
  reason?: string
  lang: string
}): Promise<void> {
  const serviceAccount = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON!)
  const auth = new google.auth.GoogleAuth({
    credentials: serviceAccount,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  })
  const sheets = google.sheets({ version: 'v4', auth: auth as any })
  await sheets.spreadsheets.values.append({
    spreadsheetId: process.env.GOOGLE_SHEET_ID,
    range: 'Sheet1!A:G',
    valueInputOption: 'USER_ENTERED',
    requestBody: {
      values: [[
        new Date().toISOString(),
        fields.first_name ?? '',
        fields.last_name ?? '',
        fields.email ?? '',
        fields.phone ?? '',
        fields.reason ?? '',
        fields.lang,
      ]],
    },
  })
}

async function sendEmail(fields: {
  first_name?: string
  last_name?: string
  email?: string
  phone?: string
  reason?: string
}): Promise<void> {
  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.GMAIL_USER,
      pass: process.env.GMAIL_APP_PASSWORD,
    },
  })
  const name = `${fields.first_name ?? ''} ${fields.last_name ?? ''}`.trim()
  const reasonSnippet = (fields.reason ?? '').substring(0, 80)
  await transporter.sendMail({
    from: process.env.GMAIL_USER,
    to: process.env.GMAIL_USER,
    subject: `New lead: ${name} — ${reasonSnippet}`,
    text: [
      `New lead from workflowautomation.ca`,
      ``,
      `Name:   ${name}`,
      `Email:  ${fields.email ?? '—'}`,
      `Phone:  ${fields.phone ?? '—'}`,
      `Reason: ${fields.reason ?? '—'}`,
    ].join('\n'),
    html: `
      <h2>New lead from workflowautomation.ca</h2>
      <table>
        <tr><td><strong>Name</strong></td><td>${name}</td></tr>
        <tr><td><strong>Email</strong></td><td>${fields.email ?? '—'}</td></tr>
        <tr><td><strong>Phone</strong></td><td>${fields.phone ?? '—'}</td></tr>
        <tr><td><strong>Reason</strong></td><td>${fields.reason ?? '—'}</td></tr>
      </table>
    `,
  })
}

export async function notifyLead(sessionId: string): Promise<void> {
  const session = await loadSession(sessionId)
  if (!session) throw new Error(`Session not found: ${sessionId}`)

  const payload = { ...session.fields, lang: session.lang }

  const [sheetResult, emailResult] = await Promise.allSettled([
    withRetry(() => appendToSheet(payload)),
    withRetry(() => sendEmail(session.fields)),
  ])

  const failed = sheetResult.status === 'rejected' || emailResult.status === 'rejected'
  await upsertSession({ ...session, notify_status: failed ? 'failed' : 'sent' })

  if (failed) {
    const reasons = [
      sheetResult.status === 'rejected' ? `sheet: ${sheetResult.reason}` : null,
      emailResult.status === 'rejected' ? `email: ${emailResult.reason}` : null,
    ].filter(Boolean).join(', ')
    throw new Error(`Notify partial failure — ${reasons}`)
  }
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
npm test -- --testPathPattern notify
```

Expected: PASS (3 withRetry tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/notify.ts src/lib/__tests__/notify.test.ts
git commit -m "feat: add notify library with withRetry, Gmail, and Sheets integration"
```

---

## Task 7: POST /api/chat Route

**Files:**
- Create: `src/app/api/chat/route.ts`
- Create: `__tests__/api/chat.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// __tests__/api/chat.test.ts
import { POST } from '@/app/api/chat/route'
import { NextRequest } from 'next/server'

jest.mock('@/lib/supabase', () => ({
  loadSession: jest.fn(),
  upsertSession: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('@/lib/gpt', () => ({
  extractField: jest.fn(),
  generateQaReply: jest.fn(),
}))

jest.mock('@/lib/notify', () => ({
  notifyLead: jest.fn().mockResolvedValue(undefined),
}))

import { loadSession, upsertSession } from '@/lib/supabase'
import { extractField, generateQaReply } from '@/lib/gpt'

const mockLoadSession = loadSession as jest.Mock
const mockUpsertSession = upsertSession as jest.Mock
const mockExtractField = extractField as jest.Mock
const mockGenerateQaReply = generateQaReply as jest.Mock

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
    expect(body.calendly_url).toContain('marie@t.com')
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
```

- [ ] **Step 2: Run test to confirm it fails**

```bash
npm test -- --testPathPattern api/chat
```

Expected: FAIL — route not found.

- [ ] **Step 3: Write `src/app/api/chat/route.ts`**

```typescript
import { NextRequest, NextResponse, after } from 'next/server'
import { loadSession, upsertSession, Session } from '@/lib/supabase'
import { extractField, generateQaReply } from '@/lib/gpt'
import { notifyLead } from '@/lib/notify'
import { getStep, isComplete, REPROMPTS, STEPS } from '@/lib/state-machine'

function buildCalendlyUrl(fields: Session['fields']): string {
  const base = process.env.CALENDLY_URL ?? ''
  const name = encodeURIComponent(`${fields.first_name ?? ''} ${fields.last_name ?? ''}`.trim())
  const email = encodeURIComponent(fields.email ?? '')
  return `${base}?name=${name}&email=${email}`
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  const { session_id, message, lang, action, history } = body as {
    session_id: string
    message?: string
    lang?: 'en' | 'fr'
    action?: 'init' | 'set_lang'
    history?: Array<{ role: 'user' | 'assistant'; content: string }>
  }

  if (!session_id) {
    return NextResponse.json({ error: 'session_id required' }, { status: 400 })
  }

  // Load or create session
  let session = await loadSession(session_id)
  if (!session) {
    const detectedLang = lang ?? 'en'
    session = { session_id, step: 0, fields: {}, lang: detectedLang, notify_status: 'pending' }
  }

  // Language switch
  if (action === 'set_lang' && (lang === 'en' || lang === 'fr')) {
    session.lang = lang
    await upsertSession(session)
    const step = getStep(session.step)
    return NextResponse.json({
      reply: step.prompt[session.lang],
      step_id: step.id,
      lang: session.lang,
      complete: isComplete(session.step),
      ...(isComplete(session.step) ? { calendly_url: buildCalendlyUrl(session.fields) } : {}),
    })
  }

  // Init: show greeting, advance to step 1
  if (action === 'init') {
    const greetingStep = STEPS[0]
    // Advance past greeting so next message hits first_name extraction
    if (session.step === 0) session.step = 1
    await upsertSession(session)
    return NextResponse.json({
      reply: greetingStep.prompt[session.lang],
      step_id: greetingStep.id,
      lang: session.lang,
      complete: false,
      ...(isComplete(session.step - 1) ? { calendly_url: buildCalendlyUrl(session.fields) } : {}),
    })
  }

  // Resume init: returning visitor already past greeting
  if (!message) {
    const step = getStep(session.step)
    return NextResponse.json({
      reply: step.prompt[session.lang],
      step_id: step.id,
      lang: session.lang,
      complete: isComplete(session.step),
      ...(isComplete(session.step) ? { calendly_url: buildCalendlyUrl(session.fields) } : {}),
    })
  }

  // Q&A mode: session already complete
  if (isComplete(session.step)) {
    const reply = await generateQaReply(session.lang, message, history ?? [])
    return NextResponse.json({
      reply,
      step_id: 'complete',
      lang: session.lang,
      complete: true,
      calendly_url: buildCalendlyUrl(session.fields),
    })
  }

  // Collection mode: extract field
  const currentStep = getStep(session.step)
  if (currentStep.extract && currentStep.field) {
    const extracted = await extractField(currentStep.field, message)
    if (!extracted.valid || !currentStep.validate(extracted.value)) {
      return NextResponse.json({
        reply: REPROMPTS[currentStep.field][session.lang],
        step_id: currentStep.id,
        lang: session.lang,
        complete: false,
      })
    }
    // Valid: save and advance
    session.fields = { ...session.fields, [currentStep.field]: extracted.value }
    session.step += 1
  } else {
    session.step += 1
  }

  await upsertSession(session)

  if (isComplete(session.step)) {
    after(async () => {
      await notifyLead(session_id).catch(() => {})
    })
    const completeStep = getStep(session.step)
    return NextResponse.json({
      reply: completeStep.prompt[session.lang],
      step_id: 'complete',
      lang: session.lang,
      complete: true,
      calendly_url: buildCalendlyUrl(session.fields),
    })
  }

  const nextStep = getStep(session.step)
  return NextResponse.json({
    reply: nextStep.prompt[session.lang],
    step_id: nextStep.id,
    lang: session.lang,
    complete: false,
  })
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
npm test -- --testPathPattern api/chat
```

Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git add src/app/api/chat/route.ts __tests__/api/chat.test.ts
git commit -m "feat: add POST /api/chat state machine route"
```

---

## Task 8: POST /api/notify Route

**Files:**
- Create: `src/app/api/notify/route.ts`
- Create: `__tests__/api/notify.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// __tests__/api/notify.test.ts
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
```

- [ ] **Step 2: Run test to confirm it fails**

```bash
npm test -- --testPathPattern api/notify
```

Expected: FAIL — route not found.

- [ ] **Step 3: Write `src/app/api/notify/route.ts`**

```typescript
import { NextRequest, NextResponse } from 'next/server'
import { notifyLead } from '@/lib/notify'

export async function POST(req: NextRequest) {
  const auth = req.headers.get('authorization')
  if (auth !== `Bearer ${process.env.WEBHOOK_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = await req.json()
  const { session_id } = body as { session_id?: string }
  if (!session_id) {
    return NextResponse.json({ error: 'session_id required' }, { status: 400 })
  }

  try {
    await notifyLead(session_id)
    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('[notify] error:', err)
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
npm test -- --testPathPattern api/notify
```

Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/app/api/notify/route.ts __tests__/api/notify.test.ts
git commit -m "feat: add POST /api/notify admin replay endpoint"
```

---

## Task 9: Widget

**Files:**
- Create: `src/widget/styles.ts`
- Create: `src/widget/index.ts`
- Run: `npm run build:widget`

- [ ] **Step 1: Write `src/widget/styles.ts`**

```typescript
export const CSS = `
:root { --wac-primary: #0057FF; }

#wac-root * { box-sizing: border-box; font-family: inherit; }

#wac-bubble {
  position: fixed; bottom: 24px; right: 24px; z-index: 9999;
  width: 56px; height: 56px; border-radius: 50%;
  background: var(--wac-primary); color: #fff;
  border: none; cursor: pointer; font-size: 24px;
  box-shadow: 0 4px 16px rgba(0,0,0,0.18);
  display: flex; align-items: center; justify-content: center;
  transition: transform 0.15s;
}
#wac-bubble:hover { transform: scale(1.08); }

#wac-panel {
  position: fixed; bottom: 92px; right: 24px; z-index: 9998;
  width: 360px; max-height: 520px;
  background: #fff; border-radius: 16px;
  box-shadow: 0 8px 32px rgba(0,0,0,0.16);
  display: flex; flex-direction: column;
  overflow: hidden;
}
#wac-panel.wac-hidden { display: none; }

#wac-header {
  background: var(--wac-primary); color: #fff;
  padding: 14px 16px; display: flex; justify-content: space-between; align-items: center;
}
#wac-header h3 { margin: 0; font-size: 15px; font-weight: 600; }
#wac-lang-toggle {
  background: rgba(255,255,255,0.2); border: none; color: #fff;
  padding: 4px 10px; border-radius: 12px; cursor: pointer; font-size: 12px;
}
#wac-lang-toggle:hover { background: rgba(255,255,255,0.3); }

#wac-messages {
  flex: 1; overflow-y: auto; padding: 16px; display: flex;
  flex-direction: column; gap: 10px;
}

.wac-msg {
  max-width: 82%; padding: 10px 14px; border-radius: 16px;
  font-size: 14px; line-height: 1.45; word-break: break-word;
}
.wac-msg-bot { background: #f0f0f0; color: #111; align-self: flex-start; border-bottom-left-radius: 4px; }
.wac-msg-user { background: var(--wac-primary); color: #fff; align-self: flex-end; border-bottom-right-radius: 4px; }

.wac-typing { display: flex; gap: 4px; align-items: center; padding: 10px 14px; }
.wac-typing span {
  width: 7px; height: 7px; border-radius: 50%; background: #aaa;
  animation: wac-bounce 1.2s infinite;
}
.wac-typing span:nth-child(2) { animation-delay: 0.2s; }
.wac-typing span:nth-child(3) { animation-delay: 0.4s; }
@keyframes wac-bounce { 0%,60%,100%{transform:translateY(0)} 30%{transform:translateY(-6px)} }

.wac-calendly-card {
  background: #f0f6ff; border: 1px solid #c8d9f5; border-radius: 12px;
  padding: 14px; margin: 4px 0;
}
.wac-calendly-card p { margin: 0 0 10px; font-size: 13px; color: #444; }
.wac-calendly-card a {
  display: inline-block; background: var(--wac-primary); color: #fff;
  padding: 8px 18px; border-radius: 8px; text-decoration: none;
  font-size: 13px; font-weight: 600;
}
.wac-calendly-card a:hover { opacity: 0.9; }

#wac-footer { padding: 10px; border-top: 1px solid #eee; display: flex; gap: 8px; }
#wac-input {
  flex: 1; border: 1px solid #ddd; border-radius: 20px;
  padding: 9px 14px; font-size: 14px; outline: none;
}
#wac-input:focus { border-color: var(--wac-primary); }
#wac-send {
  background: var(--wac-primary); color: #fff; border: none;
  border-radius: 50%; width: 38px; height: 38px; cursor: pointer;
  font-size: 16px; display: flex; align-items: center; justify-content: center;
}
#wac-send:disabled { opacity: 0.5; cursor: not-allowed; }

.wac-error-banner {
  background: #fff3cd; color: #856404; font-size: 12px;
  padding: 6px 12px; text-align: center;
}

@media (max-width: 400px) {
  #wac-panel { right: 0; bottom: 0; width: 100vw; max-height: 70vh; border-radius: 16px 16px 0 0; }
  #wac-bubble { bottom: 16px; right: 16px; }
}
`
```

- [ ] **Step 2: Write `src/widget/index.ts`**

```typescript
import { CSS } from './styles'

const API_URL = (window as any).__WAC_API_URL__ ?? ''

;(function () {
  // Inject styles
  const style = document.createElement('style')
  style.textContent = CSS
  document.head.appendChild(style)

  // State
  const sessionId: string = (() => {
    const k = 'wac_session'
    return localStorage.getItem(k) ?? (() => {
      const id = crypto.randomUUID()
      localStorage.setItem(k, id)
      return id
    })()
  })()

  const detectedLang: 'en' | 'fr' = navigator.language.startsWith('fr') ? 'fr' : 'en'
  let lang = detectedLang
  let isOpen = false
  let isComplete = false
  let calendlyUrl = ''
  let calendlyShown = false
  let history: Array<{ role: 'user' | 'assistant'; content: string }> = []
  let isLoading = false

  // Build DOM
  const root = document.createElement('div')
  root.id = 'wac-root'
  root.innerHTML = `
    <button id="wac-bubble" aria-label="Open chat">💬</button>
    <div id="wac-panel" class="wac-hidden">
      <div id="wac-header">
        <h3>Workflow Automation Canada</h3>
        <button id="wac-lang-toggle">${lang === 'fr' ? 'EN' : 'FR'}</button>
      </div>
      <div id="wac-messages"></div>
      <div id="wac-footer">
        <input id="wac-input" type="text" placeholder="${lang === 'fr' ? 'Écrivez un message…' : 'Type a message…'}" />
        <button id="wac-send">➤</button>
      </div>
    </div>
  `
  document.body.appendChild(root)

  const bubble = document.getElementById('wac-bubble')!
  const panel = document.getElementById('wac-panel')!
  const messages = document.getElementById('wac-messages')!
  const input = document.getElementById('wac-input') as HTMLInputElement
  const sendBtn = document.getElementById('wac-send') as HTMLButtonElement
  const langToggle = document.getElementById('wac-lang-toggle')!

  function appendMessage(text: string, role: 'bot' | 'user') {
    const div = document.createElement('div')
    div.className = `wac-msg wac-msg-${role}`
    div.textContent = text
    messages.appendChild(div)
    messages.scrollTop = messages.scrollHeight
    return div
  }

  function showTyping() {
    const div = document.createElement('div')
    div.className = 'wac-msg wac-msg-bot wac-typing'
    div.innerHTML = '<span></span><span></span><span></span>'
    div.id = 'wac-typing'
    messages.appendChild(div)
    messages.scrollTop = messages.scrollHeight
  }

  function removeTyping() {
    document.getElementById('wac-typing')?.remove()
  }

  function showCalendlyCard() {
    if (calendlyShown || !calendlyUrl) return
    calendlyShown = true
    const card = document.createElement('div')
    card.className = 'wac-calendly-card'
    const label = lang === 'fr'
      ? 'Réservez un appel gratuit de 25 minutes — vos informations sont déjà remplies.'
      : 'Book a free 25-min call — your info is pre-filled.'
    const btnLabel = lang === 'fr' ? 'Planifier maintenant →' : 'Schedule Now →'
    card.innerHTML = `<p>${label}</p><a href="${calendlyUrl}" target="_blank" rel="noopener">${btnLabel}</a>`
    messages.appendChild(card)
    messages.scrollTop = messages.scrollHeight
  }

  function setLoading(val: boolean) {
    isLoading = val
    sendBtn.disabled = val
    input.disabled = val
  }

  async function callApi(body: object): Promise<any> {
    const res = await fetch(`${API_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sessionId, lang, ...body }),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return res.json()
  }

  async function handleResponse(data: any) {
    removeTyping()
    appendMessage(data.reply, 'bot')
    history.push({ role: 'assistant', content: data.reply })
    if (data.lang) lang = data.lang
    if (data.complete && !isComplete) {
      isComplete = true
      calendlyUrl = data.calendly_url ?? ''
      showCalendlyCard()
    }
  }

  async function sendMessage(text: string) {
    if (!text.trim() || isLoading) return
    appendMessage(text, 'user')
    history.push({ role: 'user', content: text })
    input.value = ''
    setLoading(true)
    showTyping()
    try {
      const body = isComplete
        ? { message: text, history: history.slice(-10) }
        : { message: text }
      const data = await callApi(body)
      await handleResponse(data)
    } catch {
      removeTyping()
      const errMsg = lang === 'fr'
        ? 'Oups ! Une erreur est survenue. Veuillez réessayer.'
        : 'Oops! Something went wrong. Please try again.'
      appendMessage(errMsg, 'bot')
    } finally {
      setLoading(false)
    }
  }

  async function openPanel() {
    isOpen = true
    panel.classList.remove('wac-hidden')
    bubble.textContent = '✕'
    if (messages.childElementCount === 0) {
      setLoading(true)
      showTyping()
      try {
        const data = await callApi({ action: 'init' })
        await handleResponse(data)
        // If resuming a complete session, show calendly card immediately
        if (data.complete && data.calendly_url) {
          calendlyUrl = data.calendly_url
          showCalendlyCard()
        }
      } catch {
        removeTyping()
      } finally {
        setLoading(false)
      }
    }
    input.focus()
  }

  function closePanel() {
    isOpen = false
    panel.classList.add('wac-hidden')
    bubble.textContent = '💬'
  }

  // Event listeners
  bubble.addEventListener('click', () => (isOpen ? closePanel() : openPanel()))

  sendBtn.addEventListener('click', () => sendMessage(input.value))

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage(input.value)
    }
  })

  langToggle.addEventListener('click', async () => {
    const newLang = lang === 'en' ? 'fr' : 'en'
    langToggle.textContent = lang // will show old lang as "switch back" option
    setLoading(true)
    showTyping()
    try {
      const data = await callApi({ action: 'set_lang', lang: newLang })
      lang = newLang
      langToggle.textContent = lang === 'fr' ? 'EN' : 'FR'
      input.placeholder = lang === 'fr' ? 'Écrivez un message…' : 'Type a message…'
      await handleResponse(data)
    } catch {
      removeTyping()
    } finally {
      setLoading(false)
    }
  })
})()
```

- [ ] **Step 3: Build the widget**

```bash
npm run build:widget
```

Expected: `public/widget.js` created (no errors).

- [ ] **Step 4: Verify bundle size**

```bash
wc -c public/widget.js
```

Expected: under 20 000 bytes (~20 KB). If larger, check for unintended imports.

- [ ] **Step 5: Commit**

```bash
git add src/widget public/widget.js
git commit -m "feat: add vanilla JS widget with bilingual UI and state machine integration"
```

---

## Task 10: Full Test Suite + Verification

**Files:** no new files — run all tests, then manual smoke test

- [ ] **Step 1: Run full test suite**

```bash
npm test
```

Expected: all tests pass across `state-machine`, `supabase`, `gpt`, `notify`, `api/chat`, `api/notify`.

- [ ] **Step 2: Set real env vars in `.env.local`**

Fill in all variables from `.env.local.example` with real values:
- `OPENAI_API_KEY` — OpenAI dashboard
- `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` — Supabase project settings
- `GMAIL_USER=workflowautomationcanada@gmail.com`
- `GMAIL_APP_PASSWORD` — Gmail → Security → 2-Step Verification → App Passwords → create one named "WA Agent"
- `GOOGLE_SHEET_ID` — create a Sheet with headers `Timestamp | First Name | Last Name | Email | Phone | Reason | Lang`, share with service account email (Editor), copy ID from URL
- `GOOGLE_SERVICE_ACCOUNT_JSON` — GCP → IAM → Service Accounts → create → download JSON → paste as single-line string
- `CALENDLY_URL=https://calendly.com/your-slug/25min`
- `WEBHOOK_SECRET` — run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and use output
- `NEXT_PUBLIC_APP_URL=http://localhost:3000`

- [ ] **Step 3: Run the Supabase migration**

In Supabase dashboard → SQL Editor, paste and run:
```sql
-- (contents of supabase/migrations/001_sessions.sql)
```

- [ ] **Step 4: Start dev server**

```bash
npm run dev
```

Expected: `http://localhost:3000` loads.

- [ ] **Step 5: Smoke test — full lead capture flow**

Open `http://localhost:3000` in browser. Open browser console (Network tab).

1. Create a test HTML page at `public/test.html`:
```html
<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Widget Test</title></head>
<body>
<h1>Widget Test Page</h1>
<script>window.__WAC_API_URL__ = 'http://localhost:3000'</script>
<script src="/widget.js" defer></script>
</body>
</html>
```

2. Open `http://localhost:3000/test.html`
3. Click the chat bubble — greeting message should appear in English
4. Type your first name → should advance to last name prompt
5. Complete all 5 fields with test data
6. After submitting reason → "Thanks!" message + Calendly card should appear
7. Check your Google Sheet — new row should be present
8. Check `workflowautomationcanada@gmail.com` — notification email should arrive
9. Test language switch: click `FR` button mid-conversation — prompt should re-render in French

- [ ] **Step 6: Smoke test — resume**

1. Close the chat bubble
2. Refresh the page
3. Click bubble again — should resume at Q&A mode (if completed) or last step (if mid-form)

- [ ] **Step 7: Smoke test — admin replay**

```bash
# Get a session_id from Supabase sessions table, then:
curl -X POST http://localhost:3000/api/notify \
  -H "Authorization: Bearer $WEBHOOK_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"session_id": "<uuid-from-supabase>"}'
```

Expected: `{"ok":true}`. Check Sheet for duplicate row (expected on replay).

- [ ] **Step 8: Final commit**

```bash
git add public/test.html
git commit -m "feat: add widget test page and complete smoke test checklist"
```

---

## WordPress Embed (Post-Deploy)

After deploying to Vercel, add to WordPress (Appearance → Theme Editor → `footer.php` or via a custom HTML block):

```html
<script>window.__WAC_API_URL__ = 'https://YOUR-VERCEL-URL.vercel.app'</script>
<script src="https://YOUR-VERCEL-URL.vercel.app/widget.js" defer></script>
```

To override brand colour, add to WordPress CSS (Appearance → Customize → Additional CSS):
```css
:root { --wac-primary: #YOUR-BRAND-COLOR; }
```

---

## Spec Coverage Check

| Spec requirement | Covered in task |
|---|---|
| Bilingual EN/FR with auto-detect | Task 9 (widget bootstrap) |
| Manual EN/FR toggle | Task 9 (langToggle listener) |
| Resume from last step | Task 7 (`action: init` + Supabase load) |
| Lead capture: 5 fields | Task 4 (STEPS array) |
| Gmail notification | Task 6 (sendEmail) |
| Google Sheets append | Task 6 (appendToSheet) |
| Retry 3× with backoff | Task 6 (withRetry) |
| Notify never blocks conversation | Task 7 (`after()` fire-and-forget) |
| Q&A mode post-completion | Task 7 (isComplete branch → generateQaReply) |
| Calendly pre-filled URL | Task 7 (buildCalendlyUrl) |
| Admin replay endpoint | Task 8 (/api/notify) |
| Returning visitor boots into Q&A | Task 7 (init with step==6) |
| Session stored in Supabase | Task 3 |
| Static reprompts (no GPT for invalid) | Task 4 (REPROMPTS map) |

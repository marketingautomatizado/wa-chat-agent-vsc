# Design Spec: Website AI Chat Agent — workflowautomation.ca

**Date:** 2026-05-13
**Status:** Approved

---

## Summary

Bilingual (EN/FR) chat widget embedded on workflowautomation.ca (WordPress). Captures leads through a guided 5-field conversation, notifies via Gmail + Google Sheets, answers service questions with GPT-4o, and offers a pre-filled 25-min Calendly booking link on completion. State machine routing is fully deterministic — AI only generates messages and extracts field values.

---

## Architecture

```
WordPress site
  └── <script src="https://your-vercel-url.vercel.app/widget.js" defer>
        │
        ▼
  Vanilla JS Widget (chat bubble, ~6 KB, no deps)
        │  POST /api/chat  { session_id, message, lang }
        ▼
  Vercel API Route: /api/chat
        ├── Upsert session in Supabase
        ├── Determine current step (state machine lookup)
        ├── GPT-4o extract call (json_object mode) — if extract: true
        ├── Advance step if field valid
        ├── GPT-4o reply call — friendly message in EN or FR
        ├── If step == COMPLETE → fire-and-forget /api/notify
        └── Return { reply, step_id, lang, complete, calendly_url? }

  Vercel API Route: /api/notify  (internal + admin replay)
        ├── Sheets API v4: append row
        ├── Gmail SMTP: send notification email
        ├── Both run in parallel (Promise.all)
        ├── Each retries 3× with 1s/2s/4s backoff
        └── Write notify_status → Supabase session

  Vercel Static: GET /api/widget.js
        └── Self-contained widget bundle, Cache-Control: max-age=3600

  Supabase Postgres
    └── table: sessions
          session_id  uuid PK
          step        int   (default 0)
          fields      jsonb { first_name, last_name, email, phone, reason }
          lang        text  'en' | 'fr'
          notify_status text 'pending' | 'sent' | 'failed'
          created_at, updated_at
```

---

## State Machine

```typescript
type Step = {
  id: string
  field: keyof LeadFields | null
  prompt: { en: string; fr: string }
  extract: boolean
  validate: (val: string) => boolean | string
}

const STEPS: Step[] = [
  { id: 'greeting',   field: null,         extract: false, validate: () => true },
  { id: 'first_name', field: 'first_name', extract: true,  validate: notEmpty },
  { id: 'last_name',  field: 'last_name',  extract: true,  validate: notEmpty },
  { id: 'email',      field: 'email',      extract: true,  validate: isEmail  },
  { id: 'phone',      field: 'phone',      extract: true,  validate: isPhone  },
  // isPhone: lenient — accepts any string containing 7+ digits (allows intl formats)
  { id: 'reason',     field: 'reason',     extract: true,  validate: notEmpty },
  { id: 'complete',   field: null,         extract: false, validate: () => true },
]
```

**Routing logic:**
- `extract: true` → GPT-4o json_object call returns `{ value, valid }`
  - valid → save field, advance step index
  - invalid → GPT-4o generates a re-prompt in the correct language
- `step == complete` → trigger `/api/notify` (fire-and-forget), return Calendly URL, shift widget to Q&A mode
- Q&A mode → GPT-4o answers freely within system prompt scope

**Two GPT-4o call types — never mixed:**

| Type | System prompt | `response_format` |
|---|---|---|
| `extract` | "Field extractor. Return only `{value, valid}`." | `json_object` |
| `reply` | Full EN or FR service knowledge prompt | default |

---

## Widget

Embedded via single `<script>` tag on WordPress — no plugin, no build step, no npm.

**UI states:** `CLOSED → OPEN → COLLECTING → THINKING → COMPLETE → Q&A`

**Language detection:**
- On load: `navigator.language.startsWith('fr')` → French, else English
- Manual toggle: `EN | FR` button in widget header
- Toggle sends `{ action: 'set_lang', lang }` to `/api/chat`
- Session lang updated in Supabase, current step re-prompted in new language

**Session bootstrap:**
```javascript
const sessionId = localStorage.getItem('wac_session')
  ?? (() => {
    const id = crypto.randomUUID()
    localStorage.setItem('wac_session', id)
    return id
  })()
```

**Post-COMPLETE Calendly card:**
```
┌──────────────────────────────────────────┐
│  Book a free 25-min call                 │
│  We've pre-filled your info              │
│  [Schedule Now →]                        │
└──────────────────────────────────────────┘
URL: {CALENDLY_URL}?name=First+Last&email=user@example.com
```
After the card, widget shifts to Q&A mode — visitor can keep asking service questions.

**Styling:** Minimal inline CSS. `--wac-primary` CSS variable for brand colour override from WordPress theme.

---

## API Routes

### POST /api/chat
```
Body:    { session_id: string, message: string, lang?: string, action?: string }
Returns: { reply: string, step_id: string, lang: string, complete: boolean, calendly_url?: string }

1. Upsert session in Supabase (create if new, load if exists)
2. If action == 'set_lang': update lang, re-generate current step prompt, return early
3. If current step has extract: true:
   a. GPT-4o extract call (json_object): { value, valid }
   b. If valid: save field to session.fields, increment session.step
   c. If invalid: GPT-4o generates re-prompt, return without advancing
4. GPT-4o reply call: friendly message for next step in current lang
5. If new step == 'complete':
   a. fetch('/api/notify', { session_id }) — fire-and-forget (no await)
   b. Build Calendly URL with name + email pre-filled
6. Persist updated session to Supabase
7. Return response
```

### POST /api/notify
```
Body:    { session_id: string }
Headers: { Authorization: Bearer WEBHOOK_SECRET }
Returns: { ok: boolean }

1. Load session fields from Supabase
2. Promise.all([
     appendToSheet(fields),   // Sheets API v4
     sendEmail(fields)        // nodemailer Gmail SMTP
   ])
3. Each function retries independently: 3× with 1s → 2s → 4s backoff
4. On success: update notify_status = 'sent'
5. On final failure: update notify_status = 'failed', log error
   (never throws to caller — conversation always completes regardless)
```

**Google Sheet columns:** `Timestamp | First Name | Last Name | Email | Phone | Reason | Lang`

**Email:** To `workflowautomationcanada@gmail.com`
- Subject: `New lead: [First Last] — [Reason snippet]`
- Body: all 5 fields, plain text + HTML

### GET /api/widget.js
Static file route serving the compiled widget bundle.
`Cache-Control: public, max-age=3600`

---

## Supabase Schema

```sql
create table sessions (
  session_id    uuid primary key,
  step          int not null default 0,
  fields        jsonb not null default '{}',
  lang          text not null default 'en',
  notify_status text not null default 'pending',
  created_at    timestamptz default now(),
  updated_at    timestamptz default now()
);

create trigger set_updated_at
  before update on sessions
  for each row execute function moddatetime('updated_at');
```

---

## Error Handling

| Failure | Behaviour |
|---|---|
| Supabase write fails | Return last known state; widget retries on next user message |
| GPT-4o extract returns invalid JSON | Treat as invalid field, re-prompt user |
| GPT-4o timeout (>10s) | Return canned "one moment…" message, do not advance step |
| Gmail send fails | Retry 3×; log `notify_status = 'failed'`; Sheet write unaffected |
| Sheets append fails | Retry 3×; log `notify_status = 'failed'`; email unaffected |
| Both notify paths fail | `notify_status = 'failed'` in Supabase; admin replays via `POST /api/notify` with session_id |
| Widget loses network mid-conversation | Inline "Connection lost — retrying…" banner; resends on reconnect |
| Session not found in Supabase | Create fresh session, restart from greeting step |

---

## Environment Variables

```
OPENAI_API_KEY
SUPABASE_URL
SUPABASE_SERVICE_ROLE_KEY
GMAIL_USER                    # workflowautomationcanada@gmail.com
GMAIL_APP_PASSWORD            # 16-char Google App Password
GOOGLE_SHEET_ID               # extracted from Sheet URL
GOOGLE_SERVICE_ACCOUNT_JSON   # stringified service account key JSON
CALENDLY_URL                  # e.g. https://calendly.com/your-slug/25min
WEBHOOK_SECRET                # secures /api/notify against external calls
```

**Google Sheets one-time setup:**
1. Create Sheet with headers: `Timestamp | First Name | Last Name | Email | Phone | Reason | Lang`
2. Create GCP Service Account → download JSON key
3. Share the Sheet with the service account email (Editor role)
4. Add `GOOGLE_SHEET_ID` and `GOOGLE_SERVICE_ACCOUNT_JSON` to Vercel env vars

**Gmail one-time setup:**
1. Enable 2FA on workflowautomationcanada@gmail.com
2. Generate a 16-char App Password (Google Account → Security → App Passwords)
3. Add to `GMAIL_APP_PASSWORD` env var

---

## File Structure

```
src/
  app/
    api/
      chat/
        route.ts           # POST /api/chat
      notify/
        route.ts           # POST /api/notify
      widget.js/
        route.ts           # GET /api/widget.js (serves bundle)
  lib/
    state-machine.ts       # STEPS array, step routing, validators
    gpt.ts                 # extract() and reply() call wrappers
    supabase.ts            # upsertSession(), loadSession() helpers
    notify.ts              # appendToSheet(), sendEmail(), withRetry()
    widget/
      widget.ts            # widget source (compiled to bundle)
      widget.css           # widget styles
config/
  agent.json               # model id, temperature, max_tokens, context budget
prompts/
  system-en.md             # English service knowledge system prompt
  system-fr.md             # French service knowledge system prompt
docs/
  superpowers/specs/
    2026-05-13-wa-chat-agent-design.md   # this file
```

---

## Key Invariants

1. **Widget is stateless** — it only stores `session_id` in localStorage. All state lives in Supabase.
2. **AI never controls routing** — `extract` calls return structured JSON; the state machine decides what happens.
3. **Notify never blocks conversation** — `/api/notify` is fire-and-forget; CRM/email failure cannot freeze the widget.
4. **One HubSpot-equivalent push** — notify fires exactly once when `step` first reaches `complete`. Supabase `notify_status` prevents double-sends on replays.
5. **Language is per-session** — stored in Supabase, not inferred from each message. Switching mid-conversation is safe.
6. **Returning visitor (already complete)** — if `session.step` resolves to `complete` on load, the widget boots directly into Q&A mode and renders the Calendly card. The lead form is not re-shown.

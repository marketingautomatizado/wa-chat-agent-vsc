# Wally — Website Lead Capture Agent

A bilingual (English / French) chat agent that replaces the contact form on
[workflowautomation.ca](https://workflowautomation.ca). Built with Claude Code for
Workflow Automation, a CRM and business-automation consultancy in Vancouver, BC.

Live in production on the Workflow Automation website.

## What it does

Instead of filling in a static form, visitors chat with the agent:

1. It greets them and asks, one question at a time, for their name, email, phone
   (optional) and what they need help with. It switches between English and French.
2. When the conversation is done, the lead is written to a shared **Google Sheet**
   and an **email alert** goes out, so follow-up can happen right away.
3. The visitor gets a **Calendly booking link with their name and email already
   filled in**, so they can book a call while they're still engaged.
4. After that, the agent stays open to answer questions about the services.

If a visitor refreshes or comes back later, the conversation picks up where it left
off. Returning visitors who already finished aren't asked again.

## How it works

```
Website (WordPress)
  └── <script> loads widget.js
        └── POST /api/chat ──► state machine (fixed steps) ──► GPT-4o
              │                     words the replies, extracts + validates answers
              ├── session saved in Supabase
              └── on completion ──► POST /api/notify (fire-and-forget)
                                      ├── Google Sheets: append row  (3× retry)
                                      └── Gmail: email alert         (3× retry)
```

A few design choices:

- **The flow is deterministic.** A plain state machine decides which question comes
  next. The model only writes the messages and pulls clean values out of free-text
  answers. It never controls the flow, so the agent can't skip a step or go off script.
- **Notification never blocks the chat.** The Sheet and email run in parallel, each
  with its own retries. If both fail, the session is marked `failed` in Supabase and
  can be replayed through `/api/notify`.
- **Each lead is sent once.** A `notify_status` field on the session prevents
  duplicate rows and emails.
- **It stays awake.** A daily Vercel cron hits `/api/keepalive` so the free-tier
  Supabase project doesn't pause from inactivity.

## Stack

Next.js (App Router) on Vercel · TypeScript · Supabase (Postgres) · OpenAI GPT-4o ·
Google Sheets API · Gmail (nodemailer) · Calendly · esbuild for the widget bundle ·
Jest for tests.

## Project layout

| Path | What's there |
|---|---|
| `src/widget/` | The embeddable chat widget, bundled to `public/widget.js` at build time |
| `src/app/api/chat/` | Main conversation endpoint |
| `src/app/api/notify/` | Writes the lead to the Sheet and sends the email |
| `src/app/api/keepalive/` | Daily ping that keeps Supabase active |
| `src/lib/state-machine.ts` | The conversation steps and validation rules |
| `src/lib/gpt.ts` | Model calls (reply and field extraction) |
| `src/lib/notify.ts` | Google Sheets + Gmail with retry |
| `prompts/` | System prompts in English and French |
| `config/agent.json` | Model settings |
| `supabase/migrations/` | Database schema |
| `blueprint/` | Guide to reuse this agent for another business |

## Running it

```bash
npm install
cp .env.local.example .env.local   # fill in your own keys
npm run dev                        # local server
npm test                           # unit tests
npm run build                      # builds widget.js + the Next.js app
```

Environment variables are listed in `.env.local.example`. You'll need an OpenAI key,
a Supabase project (run the migration in `supabase/migrations/`), a Google service
account with edit access to your Sheet, a Gmail app password and a Calendly link.

To embed the widget on a site:

```html
<script>window.__WAC_API_URL__ = 'https://your-deployment.vercel.app';</script>
<script src="https://your-deployment.vercel.app/widget.js" defer></script>
```

## Reusing it

The agent was built to be forked for other businesses. See
[`blueprint/README.md`](blueprint/README.md) for the setup checklist and
[`blueprint/CUSTOMIZE.md`](blueprint/CUSTOMIZE.md) for which files to change.

---

Built by Xavier Vivas · [Workflow Automation](https://workflowautomation.ca)

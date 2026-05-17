# Blueprint — Bilingual Chat Agent Template

Use this guide to spin up a new chat agent for a different client in ~1 hour. The current repo is the template — fork it, customize 6 files, set 9 env vars, deploy.

## What you get

- Bilingual EN/FR chat widget embeddable on any site via single `<script>` tag
- 5-step lead capture (first name, last name, email, phone optional, reason)
- GPT-4o powered Q&A about the client's services after capture
- Lead notification: Gmail email + Google Sheets row (parallel, with 3× retry)
- Pre-filled Calendly booking link
- Session persistence in Supabase (resume mid-form on refresh)
- Deterministic state machine (no AI in control flow)

## Setup checklist (≈60 min total)

### 1. Fork & rename (2 min)

```bash
gh repo fork marketingautomatizado/wa-chat-agent-vsc --clone --remote
mv wa-chat-agent-vsc <client-slug>-chat-agent
cd <client-slug>-chat-agent
gh repo rename <client-slug>-chat-agent
```

### 2. Run the setup script (2 min)

```bash
bash scripts/setup.sh
```

The script asks for the client's company name, domain, and brand colors, then updates all the boilerplate automatically. It also offers to configure your local git author identity to the active `gh` CLI user's GitHub noreply email — **say yes**.

> **Why the git author matters:** Vercel rejects deploys when a commit's author email isn't tied to a GitHub account on the Vercel team. macOS's default git author (`username@hostname.local`) is invalid. If you skip this step, the very first `git push` after deploy will fail with "not a member of the team."

If for any reason the script can't set it, run this manually before pushing:
```bash
GH_ID=$(gh api user --jq '.id')
GH_USER=$(gh api user --jq '.login')
git config user.email "${GH_ID}+${GH_USER}@users.noreply.github.com"
git config user.name "$GH_USER"
```

Afterward, hand-edit two things:
- Service catalogue in [prompts/system-en.md](../prompts/system-en.md) and [prompts/system-fr.md](../prompts/system-fr.md)
- Greeting's example services in [src/lib/state-machine.ts](../src/lib/state-machine.ts) (`STEPS[0]`)

See [CUSTOMIZE.md](CUSTOMIZE.md) for the full find-and-replace list if you want to do it manually. Six files:

| File | What changes |
|---|---|
| [src/widget/styles.ts](../src/widget/styles.ts) | `--wac-primary`, `--wac-secondary`, `--wac-gradient` — brand colors |
| [src/widget/index.ts](../src/widget/index.ts) | Widget header text ("Workflow Automation Canada") |
| [src/lib/state-machine.ts](../src/lib/state-machine.ts) | Greeting prompt (mentions company name + services) |
| [prompts/system-en.md](../prompts/system-en.md) | English service catalogue + tone |
| [prompts/system-fr.md](../prompts/system-fr.md) | French service catalogue + tone |
| [src/middleware.ts](../src/middleware.ts) | `ALLOWED_ORIGINS` set (CORS whitelist for client's site) |

### 3. Set up Supabase (5 min)

1. Create new Supabase project at [supabase.com/dashboard](https://supabase.com/dashboard)
2. SQL Editor → paste contents of [supabase/migrations/001_sessions.sql](../supabase/migrations/001_sessions.sql) → Run
3. Settings → API → copy **Project URL** and **service_role key** for env vars

### 4. Gmail App Password (5 min)

Use the client's Gmail account (or yours acting as a relay):

1. [myaccount.google.com](https://myaccount.google.com) → Security → 2-Step Verification (enable if off)
2. Security → App passwords → name it "Chat Agent" → Create
3. Copy the 16-char password for `GMAIL_APP_PASSWORD`

### 5. Google Service Account + Sheet (10 min)

1. [console.cloud.google.com](https://console.cloud.google.com) → new project
2. APIs & Services → Library → enable **Google Sheets API**
3. APIs & Services → Credentials → Create Credentials → Service Account → name it `chat-agent-sheets`
4. Service account → Keys → Add Key → Create new key → JSON → download
5. Convert to one line: `cat ~/Downloads/<file>.json | tr -d '\n'`
6. Create Google Sheet with headers row: `Timestamp | First Name | Last Name | Email | Phone | Reason | Lang`
7. Share Sheet with service account email (`client_email` in the JSON) as **Editor**
8. Copy Sheet ID from URL (`docs.google.com/spreadsheets/d/<THIS_PART>/edit`)

### 6. Calendly URL

Set up the client's Calendly with a 25-min event (or whatever duration they want — update the widget copy too).

### 7. Deploy to Vercel (5 min)

1. [vercel.com/new](https://vercel.com/new) → import the forked GitHub repo
2. Add all 9 environment variables (see [.env.local.example](../.env.local.example)):
   - `OPENAI_API_KEY`
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GMAIL_USER`
   - `GMAIL_APP_PASSWORD`
   - `GOOGLE_SHEET_ID`
   - `GOOGLE_SERVICE_ACCOUNT_JSON`
   - `CALENDLY_URL`
   - `WEBHOOK_SECRET` (generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
3. Deploy. Note the production URL.

### 8. Add custom domain (optional, 5 min)

Vercel → Settings → Domains → add `chat.<clientdomain>.com`. Update the embed snippet to use it.

### 9. Embed on client's WordPress / website (2 min)

```html
<script>window.__WAC_API_URL__ = 'https://<vercel-url-or-custom-domain>';</script>
<script src="https://<vercel-url-or-custom-domain>/widget.js" defer data-no-optimize="1" data-cfasync="false"></script>
```

Paste into the site's `<head>` (via theme editor, header scripts plugin, or directly).

**Why the extra attributes:**
- `data-no-optimize="1"` — tells SiteGround Optimizer (and similar WP optimizers) NOT to bundle our widget.js with other site scripts. Without this, widget updates get blocked behind the optimizer's cache for hours.
- `data-cfasync="false"` — tells Cloudflare Rocket Loader to skip this script (Rocket Loader can break the widget's IIFE init timing).

If you later update the widget and visitors don't see the change, **purge the WordPress optimizer cache** (e.g., SG Optimizer → Purge SG Cache in the WP admin bar) — even with the attributes, the optimizer may have a stale snapshot from before the snippet was updated.

## Pre-launch testing

Before pointing the WordPress embed at production, run the smoke tests in [docs/superpowers/plans/2026-05-13-wa-chat-agent.md](../docs/superpowers/plans/2026-05-13-wa-chat-agent.md) → Task 10. At minimum verify:

- [ ] Full lead capture flow completes
- [ ] Email arrives at recipient
- [ ] Sheet row appears
- [ ] Calendly card renders with pre-filled name+email
- [ ] Language toggle works (EN ↔ FR mid-form)
- [ ] Returning visitor resets (already-complete session → fresh form)
- [ ] Phone field accepts any input (including "skip")
- [ ] Reason field accepts question-style answers
- [ ] Q&A mode answers service questions; refuses off-topic ("What's the weather?")

## Cost estimate per client

- **OpenAI** — ~$0.001–$0.003 per lead at GPT-4o pricing (5 extract calls + 1 completion + ~5 Q&A turns). Set a $20–$50/mo limit at [platform.openai.com/account/limits](https://platform.openai.com/account/limits)
- **Vercel** — free tier (Hobby) covers ~100k requests/mo. Upgrade to Pro ($20/mo) if you exceed
- **Supabase** — free tier (500MB DB) covers tens of thousands of sessions
- **Gmail** — free
- **Google Sheets** — free
- **Calendly** — depends on plan (free for basic, $10/mo for Pro)

**Per-client baseline:** ~$0 with light traffic, ~$10–$30/mo with active marketing.

## Maintenance

The fork is independent — bug fixes in the upstream `wa-chat-agent-vsc` repo don't auto-merge. If you want to pull upstream improvements:

```bash
git remote add upstream https://github.com/marketingautomatizado/wa-chat-agent-vsc.git
git fetch upstream
git merge upstream/main
```

Resolve any conflicts (mostly in the customized files), test, and push.

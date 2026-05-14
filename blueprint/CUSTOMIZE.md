# File-by-file customization guide

Every place you need to change for a new client. Open each file and update.

## 1. `src/widget/styles.ts` — brand colors

Find:
```css
:root {
  --wac-primary: #902ef2;
  --wac-secondary: #c930dd;
  --wac-gradient: linear-gradient(135deg, #902ef2 0%, #c930dd 100%);
}
```

Replace with the client's brand colors. Keep the same variable names — the rest of the CSS uses them.

If the client wants a different font, also update the `@import` and `font-family` lines at the top.

## 2. `src/widget/index.ts` — widget header text

Find:
```typescript
<h3>Workflow Automation Canada</h3>
```

Replace `Workflow Automation Canada` with the client's name.

## 3. `src/lib/state-machine.ts` — greeting text

Find the `greeting` step (index 0 of `STEPS`):
```typescript
en: "Hi! I'm the Workflow Automation Canada assistant. I can answer questions about our services (HubSpot, Zoho CRM, Make.com, Zapier, n8n, GoHighLevel and more) or help you get in touch. To start — what's your first name?",
fr: "Bonjour ! Je suis l'assistant de Workflow Automation Canada. Je peux répondre à vos questions sur nos services (HubSpot, Zoho CRM, Make.com, Zapier, n8n, GoHighLevel et plus) ou vous aider à nous contacter. Pour commencer — quel est votre prénom ?",
```

Replace the company name and services list. Keep the greeting structure (intro → invite to chat → ask for first name).

Also consider updating the **`complete` step** prompt (last entry in `STEPS`) if the client uses a different call duration than 25 minutes.

## 4. `prompts/system-en.md` — English Q&A knowledge base

Replace the entire content. Keep the section structure:
- Intro sentence (who is the assistant)
- `## Services` — bullet list of what the client offers
- `## Tone` — friendly/concise/etc.
- `## Scope` — what to answer and what to refuse
- `## Booking` — how to handle booking requests

## 5. `prompts/system-fr.md` — French Q&A knowledge base

Same as #4, translated. Keep parallel structure to the English version.

## 6. `src/middleware.ts` — CORS whitelist

Find:
```typescript
const ALLOWED_ORIGINS = new Set([
  'https://workflowautomation.ca',
  'https://www.workflowautomation.ca',
  'http://localhost:3000',
])
```

Replace the two production domains with the client's site. Keep `http://localhost:3000` for local dev.

If the client uses subdomains (e.g., `app.client.com`), add them here.

---

## Optional surfaces

### Calendly card label (`src/widget/index.ts`)
Currently says "Book a Free 25-min Consultation." in `renderCalendlyCard()`. Change the minutes or wording if the client's offer differs. Same for the French version (`Réservez une consultation gratuite de 25 minutes.`).

### Email notification (`src/lib/notify.ts`)
- Subject line: `New lead: ${name} — ${reasonSnippet}` — change if you want
- HTML body styling: currently a plain table — add the client's logo/branding if desired

### Google Sheet columns (`src/lib/notify.ts` + Sheet headers)
Current columns: Timestamp / First Name / Last Name / Email / Phone / Reason / Lang. To add fields, update:
1. `Sheet1!A:G` → expand range
2. The `values` array in `appendToSheet()`
3. The Sheet's header row

### Calendly slot duration
The widget says "25-min" in copy. If the client uses 30-min slots:
1. Update widget copy: `src/widget/index.ts` `renderCalendlyCard()`
2. Update `state-machine.ts` `complete` step prompt
3. Update `gpt.ts` `generateCompletionMessage` instructions

---

## Pre-commit search checklist

After customizing, run these greps to make sure no old strings remain:

```bash
grep -ri "workflow automation canada" . --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=blueprint
grep -ri "workflowautomation.ca" . --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=blueprint
grep -ri "#902ef2\|#c930dd" . --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=blueprint
```

Each should only return matches inside `blueprint/` (this folder) or be empty.

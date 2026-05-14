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
  // Phone is optional — empty string is valid (user can skip)
  if (val.trim() === '') return true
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
      en: "And your phone number? (optional)",
      fr: "Et votre numéro de téléphone ? (optionnel)",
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

import { NextRequest, NextResponse, after } from 'next/server'
import { loadSession, upsertSession, Session } from '@/lib/supabase'
import { extractField, generateQaReply, generateCompletionMessage } from '@/lib/gpt'
import { notifyLead } from '@/lib/notify'
import { getStep, isComplete, REPROMPTS, STEPS } from '@/lib/state-machine'

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 })
}

function buildCalendlyUrl(fields: Session['fields']): string {
  const base = process.env.CALENDLY_URL ?? ''
  const name = encodeURIComponent(`${fields.first_name ?? ''} ${fields.last_name ?? ''}`.trim())
  const email = encodeURIComponent(fields.email ?? '')
  return `${base}?name=${name}&email=${email}`
}

/** On init/resume, advance past any steps whose field is already in fields. */
function resolveCurrentStep(session: Session): number {
  let idx = session.step
  while (!isComplete(idx)) {
    const step = STEPS[idx]
    if (step.field && session.fields[step.field]) {
      idx += 1
    } else {
      break
    }
  }
  return idx
}

export async function POST(req: NextRequest) {
  try {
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
  if (action === 'set_lang') {
    if (lang !== 'en' && lang !== 'fr') {
      return NextResponse.json({ error: 'invalid lang' }, { status: 400 })
    }
    session.lang = lang
    await upsertSession(session)
    const step = getStep(session.step)
    const complete = isComplete(session.step)
    return NextResponse.json({
      reply: step.prompt[session.lang],
      step_id: step.id,
      lang: session.lang,
      complete,
      ...(complete ? { calendly_url: buildCalendlyUrl(session.fields) } : {}),
    })
  }

  // Init: show greeting for new sessions; resume at correct step for returning
  if (action === 'init') {
    const greetingStep = STEPS[0]

    if (session.step === 0) {
      // New session: show greeting, advance to step 1 (first_name collection)
      session.step = 1
      await upsertSession(session)
      return NextResponse.json({
        reply: greetingStep.prompt[session.lang],
        step_id: greetingStep.id,
        lang: session.lang,
        complete: false,
      })
    }

    // Returning session: resolve current step (skip already-filled fields)
    const resolvedStep = resolveCurrentStep(session)
    if (resolvedStep !== session.step) {
      session.step = resolvedStep
      await upsertSession(session)
    }

    const complete = isComplete(session.step)
    const step = getStep(session.step)
    return NextResponse.json({
      reply: step.prompt[session.lang],
      step_id: step.id,
      lang: session.lang,
      complete,
      ...(complete ? { calendly_url: buildCalendlyUrl(session.fields) } : {}),
    })
  }

  // No message — re-send current step prompt
  if (!message) {
    const step = getStep(session.step)
    const complete = isComplete(session.step)
    return NextResponse.json({
      reply: step.prompt[session.lang],
      step_id: step.id,
      lang: session.lang,
      complete,
      ...(complete ? { calendly_url: buildCalendlyUrl(session.fields) } : {}),
    })
  }

  // Q&A mode: session already complete
  if (isComplete(session.step)) {
    const calendlyUrl = buildCalendlyUrl(session.fields)
    const reply = await generateQaReply(session.lang, message, history ?? [], calendlyUrl)
    return NextResponse.json({
      reply,
      step_id: 'complete',
      lang: session.lang,
      complete: true,
      calendly_url: calendlyUrl,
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
    // Valid: save and advance.
    // If the visitor gave a full name (2+ words) at the first_name step,
    // split it into first + last and skip the dedicated last_name step.
    if (currentStep.id === 'first_name') {
      const parts = extracted.value.trim().split(/\s+/)
      if (parts.length >= 2) {
        session.fields = {
          ...session.fields,
          first_name: parts[0],
          last_name: parts.slice(1).join(' '),
        }
        session.step += 2 // skip the last_name step
      } else {
        session.fields = { ...session.fields, first_name: extracted.value }
        session.step += 1
      }
    } else {
      session.fields = { ...session.fields, [currentStep.field]: extracted.value }
      session.step += 1
    }
  } else {
    session.step += 1
  }

  await upsertSession(session)

  if (isComplete(session.step) && session.notify_status === 'pending') {
    const sessionId = session_id
    after(async () => {
      await notifyLead(sessionId).catch((err) => {
        console.error('[notifyLead] failed:', err)
      })
    })
    const completeStep = getStep(session.step)
    const reasonText = session.fields.reason ?? ''
    let reply = completeStep.prompt[session.lang]
    try {
      const dynamic = await generateCompletionMessage(session.lang, reasonText)
      if (dynamic.trim()) reply = dynamic
    } catch (err) {
      console.error('[generateCompletionMessage] fallback to static:', err)
    }
    return NextResponse.json({
      reply,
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
  } catch (err) {
    console.error('[api/chat] error:', err)
    return NextResponse.json({ error: 'internal_error' }, { status: 500 })
  }
}

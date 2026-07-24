// @ts-nocheck
import { CSS } from './styles'

const API_URL = (window as any).__WAC_API_URL__ ?? ''

;(function () {
  // Inject styles
  const style = document.createElement('style')
  style.textContent = CSS
  document.head.appendChild(style)

  // State
  const SESSION_KEY = 'wac_session'
  let sessionId: string = localStorage.getItem(SESSION_KEY) ?? (() => {
    const id = crypto.randomUUID()
    localStorage.setItem(SESSION_KEY, id)
    return id
  })()

  function resetSession() {
    sessionId = crypto.randomUUID()
    localStorage.setItem(SESSION_KEY, sessionId)
    isComplete = false
    calendlyShown = false
    calendlyUrl = ''
    history = []
  }

  const detectedLang: 'en' | 'fr' = navigator.language.startsWith('fr') ? 'fr' : 'en'
  let lang = detectedLang
  let isOpen = false
  let isComplete = false
  let calendlyUrl = ''
  let calendlyShown = false
  let history: Array<{ role: 'user' | 'assistant'; content: string }> = []
  let isLoading = false
  let currentStepId: string | null = null

  // Build DOM
  const root = document.createElement('div')
  root.id = 'wac-root'
  root.innerHTML = `
    <button id="wac-bubble" aria-label="Open chat">💬</button>
    <div id="wac-panel" class="wac-hidden">
      <div id="wac-header">
        <div id="wac-brand">
          <img id="wac-logo" src="${API_URL}/logo.png" alt="" />
          <h3>Workflow Automation Canada</h3>
        </div>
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

  function renderCalendlyCard() {
    if (!calendlyUrl) return
    const card = document.createElement('div')
    card.className = 'wac-calendly-card'
    const label = lang === 'fr'
      ? 'Réservez une consultation gratuite de 25 minutes.'
      : 'Book a Free 25-min Consultation.'
    const btnLabel = lang === 'fr' ? 'Planifier maintenant →' : 'Schedule Now →'
    card.innerHTML = `<p>${label}</p><a href="${calendlyUrl}" target="_blank" rel="noopener">${btnLabel}</a>`
    messages.appendChild(card)
    messages.scrollTop = messages.scrollHeight
  }

  function showCalendlyCard() {
    if (calendlyShown) return
    calendlyShown = true
    renderCalendlyCard()
  }

  function focusInput() {
    if (!isOpen) return
    try { input.focus({ preventScroll: true }) } catch { input.focus() }
  }

  function setLoading(val: boolean) {
    isLoading = val
    sendBtn.disabled = val
    // Do NOT disable the input — disabling a focused element causes the browser
    // to blur it, and that's the focus-loss we were chasing. Keep input editable;
    // we guard against double-submit via the isLoading flag in the Enter handler.
    if (!val) focusInput()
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
    if (data.step_id) currentStepId = data.step_id
    if (data.complete) calendlyUrl = data.calendly_url ?? calendlyUrl
    const wantsBookingCard = typeof data.reply === 'string' && data.reply.includes('[BOOK_CALL]')
    const cleanedReply = wantsBookingCard ? data.reply.replace(/\[BOOK_CALL\]/g, '').trim() : data.reply
    if (cleanedReply) appendMessage(cleanedReply, 'bot')
    history.push({ role: 'assistant', content: cleanedReply })
    if (data.lang) lang = data.lang
    if (data.complete && !isComplete) {
      isComplete = true
      showCalendlyCard()
    } else if (wantsBookingCard) {
      renderCalendlyCard()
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
        let data = await callApi({ action: 'init' })
        // Returning visitor with completed session — force a fresh form
        if (data.complete) {
          resetSession()
          data = await callApi({ action: 'init' })
        }
        await handleResponse(data)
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

  function effectiveText(raw: string): string {
    if (raw.trim()) return raw
    // Empty input is only valid on optional steps (currently just 'phone')
    if (currentStepId === 'phone') return 'skip'
    return ''
  }

  sendBtn.addEventListener('click', () => sendMessage(effectiveText(input.value)))

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage(effectiveText(input.value))
    }
  })

  // Defense against WordPress scripts (e.g., SiteGround Optimizer) that
  // disable our input as a form-throttle measure. Reactively re-enable
  // and reclaim focus the instant the attribute changes.
  const disabledGuard = new MutationObserver(() => {
    if (input.disabled) {
      input.disabled = false
      if (isOpen) {
        try { input.focus({ preventScroll: true }) } catch { input.focus() }
      }
    }
  })
  disabledGuard.observe(input, { attributes: true, attributeFilter: ['disabled'] })

  // Backup: also reclaim focus on programmatic blur (relatedTarget null/body)
  input.addEventListener('focusout', (e) => {
    if (!isOpen) return
    const target = e.relatedTarget as HTMLElement | null
    const programmatic = target === null || target === document.body
    if (!programmatic) return
    requestAnimationFrame(() => {
      if (isOpen && document.activeElement !== input) {
        try { input.focus({ preventScroll: true }) } catch { input.focus() }
      }
    })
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
      langToggle.textContent = lang === 'fr' ? 'EN' : 'FR'
    } finally {
      setLoading(false)
    }
  })
})()

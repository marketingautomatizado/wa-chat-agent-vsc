import nodemailer from 'nodemailer'
import { google } from 'googleapis'
import { loadSession, upsertSession } from './supabase'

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

function esc(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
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
        <tr><td><strong>Name</strong></td><td>${esc(name)}</td></tr>
        <tr><td><strong>Email</strong></td><td>${esc(fields.email ?? '—')}</td></tr>
        <tr><td><strong>Phone</strong></td><td>${esc(fields.phone ?? '—')}</td></tr>
        <tr><td><strong>Reason</strong></td><td>${esc(fields.reason ?? '—')}</td></tr>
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

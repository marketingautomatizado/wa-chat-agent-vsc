import { NextRequest, NextResponse } from 'next/server'
import { notifyLead } from '@/lib/notify'

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 })
}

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

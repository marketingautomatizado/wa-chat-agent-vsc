import { NextRequest, NextResponse } from 'next/server'

const ALLOWED_ORIGINS = new Set([
  'https://workflowautomation.ca',
  'https://www.workflowautomation.ca',
  'http://localhost:3000',
])

export function middleware(req: NextRequest) {
  const origin = req.headers.get('origin') ?? ''
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : 'https://workflowautomation.ca'

  if (req.method === 'OPTIONS') {
    return new NextResponse(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': allowOrigin,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Max-Age': '86400',
        'Vary': 'Origin',
      },
    })
  }

  const res = NextResponse.next()
  res.headers.set('Access-Control-Allow-Origin', allowOrigin)
  res.headers.set('Vary', 'Origin')
  return res
}

export const config = {
  matcher: '/api/:path*',
}

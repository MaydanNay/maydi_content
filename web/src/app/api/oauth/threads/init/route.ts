import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { createOAuthState } from '@/lib/oauthState'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.redirect(`${APP_URL}/login`)

  const clientId = process.env.THREADS_CLIENT_ID
  if (!clientId) {
    return NextResponse.json({ error: 'Threads не настроен: отсутствует THREADS_CLIENT_ID' }, { status: 500 })
  }

  const url = new URL('https://threads.net/oauth/authorize')
  url.searchParams.set('client_id', clientId)
  url.searchParams.set('redirect_uri', `${APP_URL}/api/oauth/threads/callback`)
  url.searchParams.set('scope', 'threads_basic,threads_content_publish')
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('state', await createOAuthState('threads'))
  return NextResponse.redirect(url)
}

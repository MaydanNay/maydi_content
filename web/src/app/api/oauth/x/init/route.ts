import { NextResponse } from 'next/server'
import { createHash, randomBytes } from 'crypto'
import { getSession } from '@/lib/auth'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.redirect(`${APP_URL}/login`)

  const clientId = process.env.X_CLIENT_ID
  if (!clientId) {
    return NextResponse.json({ error: 'X OAuth не настроен: отсутствует X_CLIENT_ID' }, { status: 500 })
  }

  // PKCE: verifier и state держим в httpOnly-куке до возврата с X
  const state = randomBytes(16).toString('base64url')
  const verifier = randomBytes(32).toString('base64url')

  const url = new URL('https://x.com/i/oauth2/authorize')
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', clientId)
  url.searchParams.set('redirect_uri', `${APP_URL}/api/oauth/x/callback`)
  url.searchParams.set('scope', 'tweet.read tweet.write users.read media.write offline.access')
  url.searchParams.set('state', state)
  url.searchParams.set('code_challenge', createHash('sha256').update(verifier).digest('base64url'))
  url.searchParams.set('code_challenge_method', 'S256')

  const response = NextResponse.redirect(url)
  response.cookies.set('x_oauth', `${state}.${verifier}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: APP_URL.startsWith('https://'),
    path: '/api/oauth/x',
    maxAge: 10 * 60
  })
  return response
}

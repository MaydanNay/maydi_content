import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'

export async function GET(request: Request) {
  const session = await getSession()
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const clientId = process.env.LINKEDIN_CLIENT_ID
  const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/api/oauth/linkedin/callback`
  const state = session.userId // Используем ID пользователя как state, чтобы знать, к кому привязать аккаунт. В идеале нужно подписывать.

  const linkedInAuthUrl = new URL('https://www.linkedin.com/oauth/v2/authorization')
  linkedInAuthUrl.searchParams.append('response_type', 'code')
  linkedInAuthUrl.searchParams.append('client_id', clientId || '')
  linkedInAuthUrl.searchParams.append('redirect_uri', redirectUri)
  linkedInAuthUrl.searchParams.append('state', state)
  linkedInAuthUrl.searchParams.append('scope', 'w_member_social openid profile')

  return NextResponse.redirect(linkedInAuthUrl.toString())
}

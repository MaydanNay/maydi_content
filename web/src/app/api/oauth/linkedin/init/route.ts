import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { createOAuthState } from '@/lib/oauthState'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

export async function GET(request: Request) {
  const session = await getSession()
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const clientId = process.env.LINKEDIN_CLIENT_ID
  if (!clientId) {
    return NextResponse.redirect(`${APP_URL}/?error=not_configured&service=linkedin`)
  }
  const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/api/oauth/linkedin/callback`
  const state = await createOAuthState('linkedin')

  const linkedInAuthUrl = new URL('https://www.linkedin.com/oauth/v2/authorization')
  linkedInAuthUrl.searchParams.append('response_type', 'code')
  linkedInAuthUrl.searchParams.append('client_id', clientId)
  linkedInAuthUrl.searchParams.append('redirect_uri', redirectUri)
  linkedInAuthUrl.searchParams.append('state', state)
  linkedInAuthUrl.searchParams.append('scope', 'w_member_social openid profile')

  return NextResponse.redirect(linkedInAuthUrl.toString())
}

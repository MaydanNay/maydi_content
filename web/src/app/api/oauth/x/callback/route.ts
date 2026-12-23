import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { encrypt } from '@/lib/encryption'
import { getSession } from '@/lib/auth'
import { requestXToken } from '@/lib/x'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

function back(query: string) {
  const response = NextResponse.redirect(`${APP_URL}/?${query}`)
  response.cookies.set('x_oauth', '', { path: '/api/oauth/x', maxAge: 0 })
  return response
}

export async function GET(request: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.redirect(`${APP_URL}/login`)

  const code = request.nextUrl.searchParams.get('code')
  const [state, verifier] = (request.cookies.get('x_oauth')?.value || '').split('.')
  if (!code || !verifier || request.nextUrl.searchParams.get('state') !== state) {
    return back('error=oauth_failed&service=x')
  }

  try {
    const tokens = await requestXToken({
      grant_type: 'authorization_code',
      code,
      redirect_uri: `${APP_URL}/api/oauth/x/callback`,
      code_verifier: verifier
    })

    const profileResponse = await fetch('https://api.x.com/2/users/me', {
      headers: { Authorization: `Bearer ${tokens.access_token}` }
    })
    const profile = await profileResponse.json()
    if (!profileResponse.ok) {
      console.error('[X OAuth] Ошибка получения профиля:', profile)
      return back('error=profile_fetch_failed&service=x')
    }

    const data = {
      providerId: profile.data.id as string,
      accessToken: encrypt(tokens.access_token),
      refreshToken: tokens.refresh_token ? encrypt(tokens.refresh_token) : null,
      expiresAt: new Date(Date.now() + tokens.expires_in * 1000)
    }
    const userId = session.userId as string
    const existing = await prisma.socialConnection.findFirst({ where: { userId, provider: 'X' } })
    const connection = existing
      ? await prisma.socialConnection.update({ where: { id: existing.id }, data })
      : await prisma.socialConnection.create({ data: { ...data, userId, provider: 'X' } })

    const { count } = await prisma.channel.updateMany({
      where: { userId, platform: 'X' },
      data: { socialConnectionId: connection.id }
    })
    if (count === 0) {
      await prisma.channel.create({
        data: {
          name: `X (@${profile.data.username})`,
          platform: 'X',
          userId,
          n8nTargetId: `x_${userId}`,
          socialConnectionId: connection.id
        }
      })
    }

    return back('success=x_connected')
  } catch (err) {
    console.error('[X OAuth] Ошибка:', err)
    return back('error=internal_error&service=x')
  }
}

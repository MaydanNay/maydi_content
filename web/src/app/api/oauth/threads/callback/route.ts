import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { encrypt } from '@/lib/encryption'
import { getSession } from '@/lib/auth'
import { checkOAuthState } from '@/lib/oauthState'
import { exchangeThreadsCode } from '@/lib/threads'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
const back = (query: string) => NextResponse.redirect(`${APP_URL}/?${query}`)

export async function GET(request: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.redirect(`${APP_URL}/login`)

  const code = request.nextUrl.searchParams.get('code')
  const state = request.nextUrl.searchParams.get('state')
  if (!code || !state || !(await checkOAuthState('threads', state))) return back('error=oauth_failed&service=threads')

  try {
    const token = await exchangeThreadsCode(code, `${APP_URL}/api/oauth/threads/callback`)

    // id берём строкой из профиля: числовой user_id из ответа токена теряет точность в JSON
    const query = new URLSearchParams({ fields: 'id,username', access_token: token.access_token })
    const profileResponse = await fetch(`https://graph.threads.net/v1.0/me?${query}`)
    const profile = await profileResponse.json()
    if (!profileResponse.ok || !profile.id) {
      console.error('[Threads OAuth] Ошибка получения профиля:', profile)
      return back('error=profile_fetch_failed&service=threads')
    }

    const data = {
      providerId: String(profile.id),
      accessToken: encrypt(token.access_token),
      expiresAt: new Date(Date.now() + token.expires_in * 1000)
    }
    const userId = session.userId as string
    const existing = await prisma.socialConnection.findFirst({ where: { userId, provider: 'THREADS' } })
    const connection = existing
      ? await prisma.socialConnection.update({ where: { id: existing.id }, data })
      : await prisma.socialConnection.create({ data: { ...data, userId, provider: 'THREADS' } })

    const { count } = await prisma.channel.updateMany({
      where: { userId, platform: 'THREADS' },
      data: { socialConnectionId: connection.id }
    })
    if (count === 0) {
      await prisma.channel.create({
        data: {
          name: `Threads (@${profile.username})`,
          platform: 'THREADS',
          userId,
          n8nTargetId: `threads_${userId}`,
          socialConnectionId: connection.id
        }
      })
    }
    return back('success=threads_connected')
  } catch (err) {
    console.error('[Threads OAuth] Ошибка:', err)
    return back('error=internal_error&service=threads')
  }
}

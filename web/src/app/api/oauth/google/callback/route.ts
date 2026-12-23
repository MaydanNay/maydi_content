import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { encrypt } from '@/lib/encryption'
import { getSession } from '@/lib/auth'
import { checkOAuthState } from '@/lib/oauthState'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const code = searchParams.get('code')
  const state = searchParams.get('state') // формат: "service.nonce"
  const error = searchParams.get('error')

  if (error || !code || !state) {
    console.error('[Google OAuth] Ошибка или отсутствующие параметры:', { error, code: !!code, state: !!state })
    return NextResponse.redirect(`${APP_URL}/profile?error=oauth_failed&service=google`)
  }

  // Владельца берём из сессии, а не из адреса
  const session = await getSession()
  if (!session || !(await checkOAuthState('google', state))) {
    return NextResponse.redirect(`${APP_URL}/profile?error=invalid_state&service=google`)
  }
  const userId = session.userId as string
  const service = state.split('.')[0]
  const provider = service === 'youtube' ? 'YOUTUBE' : (service === 'calendar' ? 'GOOGLE_CALENDAR' : 'GMAIL')

  const clientId = process.env.GOOGLE_CLIENT_ID
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET
  // Redirect URI должен ТОЧНО совпадать с Google Cloud Console
  const redirectUri = `${APP_URL}/api/oauth/google/callback`

  if (!clientId || !clientSecret) {
    console.error('[Google OAuth] Отсутствуют GOOGLE_CLIENT_ID или GOOGLE_CLIENT_SECRET')
    return NextResponse.redirect(`${APP_URL}/profile?error=not_configured&service=${service}`)
  }

  try {
    // 1. Обмен code на токены (access_token + refresh_token)
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
      }),
    })

    const tokenData = await tokenResponse.json()

    if (!tokenResponse.ok) {
      console.error(`[Google OAuth] Ошибка обмена code → токен (${provider}):`, tokenData)
      return NextResponse.redirect(`${APP_URL}/profile?error=token_exchange_failed&service=${service}`)
    }

    // refresh_token присутствует только при первой авторизации с access_type=offline + prompt=consent
    const { access_token, refresh_token, expires_in } = tokenData

    if (!refresh_token) {
      console.error(`[Google OAuth] refresh_token отсутствует! Убедитесь, что инициализация идёт через /api/oauth/google/init с access_type=offline и prompt=consent.`)
      return NextResponse.redirect(`${APP_URL}/profile?error=no_refresh_token&service=${service}`)
    }

    // 2. Получаем email и имя пользователя (email → providerId/accountId)
    const profileResponse = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${access_token}` },
    })
    const profileData = await profileResponse.json()

    if (!profileResponse.ok || !profileData.email) {
      console.error(`[Google OAuth] Ошибка получения профиля (${provider}):`, profileData)
      return NextResponse.redirect(`${APP_URL}/profile?error=profile_fetch_failed&service=${service}`)
    }

    const email: string = profileData.email
    const displayName: string = profileData.name || email

    // 3. Шифруем ТОЛЬКО refresh_token и сохраняем в поле accessToken БД
    // access_token живёт ~1 час — его не храним, генерируем на лету перед каждой отправкой
    const encryptedRefreshToken = encrypt(refresh_token)
    // expiresAt отражает время жизни текущего access_token (не refresh_token)
    const expiresAt = expires_in ? new Date(Date.now() + expires_in * 1000) : null

    // Upsert SocialConnection: обновляем если есть, создаём если нет
    let connection = await prisma.socialConnection.findFirst({
      where: { userId, provider }
    })

    if (connection) {
      connection = await prisma.socialConnection.update({
        where: { id: connection.id },
        data: {
          // ВАЖНО: в accessToken хранится зашифрованный refresh_token
          accessToken: encryptedRefreshToken,
          providerId: email,
          expiresAt,
        }
      })
    } else {
      connection = await prisma.socialConnection.create({
        data: {
          userId,
          provider,
          providerId: email,
          // ВАЖНО: в accessToken хранится зашифрованный refresh_token
          accessToken: encryptedRefreshToken,
          expiresAt,
        }
      })
    }

    // 4. Создаём/обновляем Channel привязанный к этому SocialConnection (Только для GMAIL и YOUTUBE)
    if (service !== 'calendar') {
      const platform = provider // 'GMAIL' или 'YOUTUBE'
      const n8nTargetId = `${service}_${userId}` // 'gmail_userId' или 'youtube_userId'
      const channelName = `${service === 'youtube' ? 'YouTube' : 'Gmail'} (${displayName})`

      const existingChannel = await prisma.channel.findFirst({
        where: { userId, platform }
      })

      if (!existingChannel) {
        await prisma.channel.create({
          data: {
            name: channelName,
            platform,
            userId,
            n8nTargetId,
            socialConnectionId: connection.id
          }
        })
      } else {
        await prisma.channel.updateMany({
          where: { userId, platform: existingChannel.platform },
          data: { socialConnectionId: connection.id }
        })
      }
    }

    console.log(`[Google OAuth] ✅ Успешно подключён ${provider} для пользователя ${userId} (${email})`)
    return NextResponse.redirect(`${APP_URL}/profile?success=${service}_connected`)

  } catch (err) {
    console.error(`[Google OAuth] Необработанное исключение (${provider}):`, err)
    return NextResponse.redirect(`${APP_URL}/profile?error=internal_error&service=${service}`)
  }
}

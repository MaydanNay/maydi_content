import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { encrypt } from '@/lib/encryption'
import { getSession } from '@/lib/auth'
import { checkOAuthState } from '@/lib/oauthState'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const code = searchParams.get('code')
  const state = searchParams.get('state')
  const error = searchParams.get('error')

  if (error || !code || !state) {
    return NextResponse.redirect(`${APP_URL}/?error=oauth_failed&service=linkedin`)
  }

  // Владельца берём из сессии, а не из адреса
  const session = await getSession()
  if (!session || !(await checkOAuthState('linkedin', state))) {
    return NextResponse.redirect(`${APP_URL}/?error=oauth_failed&service=linkedin`)
  }
  const userId = session.userId as string

  const clientId = process.env.LINKEDIN_CLIENT_ID
  const clientSecret = process.env.LINKEDIN_CLIENT_SECRET
  const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/api/oauth/linkedin/callback`

  try {
    // 1. Обмен кода на токен
    const tokenResponse = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: clientId || '',
        client_secret: clientSecret || '',
        redirect_uri: redirectUri,
      }),
    })

    const tokenData = await tokenResponse.json()

    if (!tokenResponse.ok) {
      console.error('LinkedIn Token Error:', tokenData)
      return NextResponse.redirect(`${APP_URL}/?error=token_exchange_failed&service=linkedin`)
    }

    const { access_token, expires_in, refresh_token, refresh_token_expires_in } = tokenData

    // 2. Получение данных профиля для providerId (urn:li:person:...)
    const profileResponse = await fetch('https://api.linkedin.com/v2/userinfo', {
      headers: {
        Authorization: `Bearer ${access_token}`,
      },
    })
    
    const profileData = await profileResponse.json()
    
    if (!profileResponse.ok) {
      console.error('LinkedIn Profile Error:', profileData)
      return NextResponse.redirect(`${APP_URL}/?error=profile_fetch_failed&service=linkedin`)
    }

    // В userinfo LinkedIn sub - это URN, который нам нужен
    const providerId = profileData.sub 

    // 3. Шифрование и сохранение в БД
    const expiresAt = expires_in ? new Date(Date.now() + expires_in * 1000) : null

    // Проверяем, есть ли уже такой коннект
    let connection = await prisma.socialConnection.findFirst({
      where: { userId, provider: 'LINKEDIN' }
    })

    if (connection) {
      connection = await prisma.socialConnection.update({
        where: { id: connection.id },
        data: {
          accessToken: encrypt(access_token),
          refreshToken: refresh_token ? encrypt(refresh_token) : null,
          expiresAt,
          providerId
        }
      })
    } else {
      connection = await prisma.socialConnection.create({
        data: {
          userId,
          provider: 'LINKEDIN',
          providerId,
          accessToken: encrypt(access_token),
          refreshToken: refresh_token ? encrypt(refresh_token) : null,
          expiresAt,
        }
      })
    }

    // Опционально: автоматически создаем Channel для этого коннекта, если его нет
    const existingChannel = await prisma.channel.findFirst({
      where: { userId, platform: 'LINKEDIN' }
    })

    if (!existingChannel) {
      await prisma.channel.create({
        data: {
          name: profileData.name || 'Мой LinkedIn',
          platform: 'LINKEDIN',
          userId,
          n8nTargetId: `linkedin_${userId}`, // уникальный таргет
          socialConnectionId: connection.id
        }
      })
    } else {
      // Обновляем ссылку на коннект
      await prisma.channel.updateMany({
        where: { userId, platform: existingChannel.platform },
        data: { socialConnectionId: connection.id }
      })
    }

    return NextResponse.redirect(`${APP_URL}/?success=linkedin_connected`)

  } catch (err) {
    console.error('OAuth Callback Error:', err)
    return NextResponse.redirect(`${APP_URL}/?error=internal_error&service=linkedin`)
  }
}

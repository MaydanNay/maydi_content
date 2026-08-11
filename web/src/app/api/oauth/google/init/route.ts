import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

// Разные scope'ы для разных Google-сервисов
const SCOPES: Record<string, string[]> = {
  gmail: [
    'https://www.googleapis.com/auth/gmail.send',
    'https://www.googleapis.com/auth/userinfo.email',
    'https://www.googleapis.com/auth/userinfo.profile'
  ],
  youtube: [
    'https://www.googleapis.com/auth/youtube.upload',
    'https://www.googleapis.com/auth/userinfo.email',
    'https://www.googleapis.com/auth/userinfo.profile'
  ],
  calendar: [
    'https://www.googleapis.com/auth/calendar.events',
    'https://www.googleapis.com/auth/userinfo.email',
    'https://www.googleapis.com/auth/userinfo.profile'
  ]
}

export async function GET(request: Request) {
  const session = await getSession()
  if (!session) {
    return NextResponse.redirect(`${APP_URL}/login`)
  }

  const { searchParams } = new URL(request.url)
  const service = searchParams.get('service') || 'gmail'

  if (!SCOPES[service]) {
    return NextResponse.json({ error: `Неизвестный сервис Google: "${service}". Допустимые значения: gmail, youtube, calendar` }, { status: 400 })
  }

  const clientId = process.env.GOOGLE_CLIENT_ID
  const redirectUri = `${APP_URL}/api/oauth/google/callback`

  if (!clientId) {
    return NextResponse.json({ error: 'Google OAuth не настроен: отсутствует GOOGLE_CLIENT_ID' }, { status: 500 })
  }

  // КРИТИЧНО: кодируем userId и service в state через разделитель "|"
  // Это позволяет callback-роуту знать, какой провайдер (GMAIL/YOUTUBE) записать в БД
  const state = `${session.userId}|${service}`

  const googleAuthUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  googleAuthUrl.searchParams.append('response_type', 'code')
  googleAuthUrl.searchParams.append('client_id', clientId)
  googleAuthUrl.searchParams.append('redirect_uri', redirectUri)
  googleAuthUrl.searchParams.append('state', state)
  // КРИТИЧНО: access_type=offline + prompt=consent гарантируют получение refresh_token
  googleAuthUrl.searchParams.append('access_type', 'offline')
  googleAuthUrl.searchParams.append('prompt', 'consent')
  googleAuthUrl.searchParams.append('scope', SCOPES[service].join(' '))

  return NextResponse.redirect(googleAuthUrl.toString())
}

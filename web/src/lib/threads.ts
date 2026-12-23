import { prisma } from '@/lib/prisma'
import { encrypt, decrypt } from '@/lib/encryption'

const GRAPH = 'https://graph.threads.net'
const REFRESH_BEFORE_MS = 7 * 24 * 60 * 60 * 1000

async function readToken(response: Response): Promise<{ access_token: string; expires_in: number }> {
  const data = await response.json()
  if (!response.ok || !data.access_token) {
    throw new Error(`Threads отклонил авторизацию: ${data.error_message || data.error?.message || response.status}`)
  }
  return data
}

// Код -> короткий токен (около часа) -> долгий (60 дней)
export async function exchangeThreadsCode(code: string, redirectUri: string) {
  const clientId = process.env.THREADS_CLIENT_ID
  const clientSecret = process.env.THREADS_CLIENT_SECRET
  if (!clientId || !clientSecret) throw new Error('THREADS_CLIENT_ID и THREADS_CLIENT_SECRET не настроены')

  const short = await readToken(await fetch(`${GRAPH}/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
      code
    })
  }))

  const query = new URLSearchParams({
    grant_type: 'th_exchange_token',
    client_secret: clientSecret,
    access_token: short.access_token
  })
  return readToken(await fetch(`${GRAPH}/access_token?${query}`))
}

// Долгий токен продлевается, только пока не истёк, поэтому обновляем заранее
export async function getThreadsAccessToken(connectionId: string): Promise<string> {
  const connection = await prisma.socialConnection.findUniqueOrThrow({ where: { id: connectionId } })
  const token = decrypt(connection.accessToken)
  const expiresAt = connection.expiresAt?.getTime() ?? 0

  if (expiresAt && expiresAt < Date.now()) throw new Error('срок подключения истёк, войдите в Threads заново')
  if (expiresAt - Date.now() > REFRESH_BEFORE_MS) return token

  try {
    const query = new URLSearchParams({ grant_type: 'th_refresh_token', access_token: token })
    const fresh = await readToken(await fetch(`${GRAPH}/refresh_access_token?${query}`, { signal: AbortSignal.timeout(30_000) }))
    await prisma.socialConnection.update({
      where: { id: connectionId },
      data: {
        accessToken: encrypt(fresh.access_token),
        expiresAt: new Date(Date.now() + fresh.expires_in * 1000)
      }
    })
    return fresh.access_token
  } catch (error) {
    // Старый токен ещё действует: продлим при следующей отправке
    console.error('[Threads] Не удалось продлить токен:', error)
    return token
  }
}

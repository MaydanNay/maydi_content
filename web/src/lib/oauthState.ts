import { randomBytes } from 'crypto'
import { cookies } from 'next/headers'

const cookieName = (provider: string) => `oauth_state_${provider}`

// state связывает возврат от провайдера с браузером, начавшим вход (защита от подмены аккаунта)
export async function createOAuthState(provider: string, prefix = ''): Promise<string> {
  const state = prefix + randomBytes(16).toString('base64url')
  const store = await cookies()
  store.set(cookieName(provider), state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: (process.env.NEXT_PUBLIC_APP_URL || '').startsWith('https://'),
    path: '/',
    maxAge: 10 * 60
  })
  return state
}

export async function checkOAuthState(provider: string, state: string): Promise<boolean> {
  const store = await cookies()
  const expected = store.get(cookieName(provider))?.value
  store.delete(cookieName(provider))
  return !!expected && expected === state
}

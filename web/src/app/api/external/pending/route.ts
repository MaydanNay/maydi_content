import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { decrypt } from '@/lib/encryption'
import { publishToTelegram } from '@/lib/telegram'

// Единая функция для обновления Google access_token из refresh_token
// Используется для GMAIL и YOUTUBE (оба сервиса — Google OAuth 2.0)
async function refreshGoogleAccessToken(encryptedRefreshToken: string): Promise<string | null> {
  const refreshToken = decrypt(encryptedRefreshToken)
  if (!refreshToken) return null

  const clientId = process.env.GOOGLE_CLIENT_ID
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET

  if (!clientId || !clientSecret) {
    console.error('[Google] Отсутствуют GOOGLE_CLIENT_ID или GOOGLE_CLIENT_SECRET')
    return null
  }

  try {
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: clientId,
        client_secret: clientSecret,
      }),
    })

    const data = await response.json()

    if (!response.ok || !data.access_token) {
      console.error('[Google] Ошибка обновления access_token:', data)
      return null
    }

    return data.access_token
  } catch (err) {
    console.error('[Google] Исключение при обновлении токена:', err)
    return null
  }
}

export async function GET(request: Request) {
  const apiKey = request.headers.get('X-API-Key')
  if (apiKey !== process.env.EXTERNAL_API_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const pending = await prisma.post.findMany({
    where: {
      status: 'SCHEDULED',
      scheduledAt: { lte: new Date() }
    },
    include: {
      channels: {
        include: {
          channel: {
            include: { socialConnection: true }
          }
        }
      },
      attachments: true
    }
  })

  // Используем Promise.all для async-обработки Google-токенов
  const pendingWithUrls = await Promise.all(pending.map(async (post: any) => {
    let hasTelegram = false;
    let telegramError = null;

    const targets = (await Promise.all(post.channels.map(async (pc: any) => {
      const channel = pc.channel
      const connection = channel.socialConnection

      // SaaS Policy: требуем реальный OAuth-токен из БД
      if (!connection || !connection.accessToken) {
        console.warn(`[SaaS Policy] Пропуск канала "${channel.name}" (${channel.id}): отсутствует OAuth-токен.`)
        return null
      }

      if (channel.platform === 'TELEGRAM') {
        hasTelegram = true;
        try {
          const decryptedToken = decrypt(connection.accessToken);
          if (!decryptedToken) throw new Error('Failed to decrypt token');
          
          const telegramChannel = {
            id: channel.id,
            name: channel.name,
            platform: channel.platform,
            n8nTargetId: channel.n8nTargetId,
            socialConnection: {
              accessToken: decryptedToken,
              providerId: connection.providerId
            }
          };
          
          await publishToTelegram(post, telegramChannel);
        } catch (e: any) {
          telegramError = e.message || 'Unknown Telegram Error';
        }
        return null; // Do not pass to n8n
      }

      // Для Google-сервисов (GMAIL и YOUTUBE):
      // В БД хранится зашифрованный refresh_token. Перед отправкой в n8n
      // получаем свежий access_token (живёт ~1 час) через Google OAuth 2.0
      if (channel.platform === 'GMAIL' || channel.platform === 'YOUTUBE') {
        const freshAccessToken = await refreshGoogleAccessToken(connection.accessToken)
        if (!freshAccessToken) {
          console.warn(`[Google/${channel.platform}] Пропуск канала "${channel.name}": не удалось обновить access_token. refresh_token мог устареть — требуется повторная авторизация.`)
          return null
        }
        return {
          platform: channel.platform,
          accessToken: freshAccessToken, // свежий, живёт ~1 час
          accountId: connection.providerId  // email пользователя
        }
      }

      // Для всех остальных платформ (LinkedIn, Threads и т.д.)
      // — стандартная расшифровка постоянного токена из БД
      return {
        platform: channel.platform,
        accessToken: decrypt(connection.accessToken),
        accountId: connection.providerId
      }
    }))).filter(Boolean)

    if (hasTelegram) {
      if (telegramError) {
        await prisma.post.update({
          where: { id: post.id },
          data: { status: 'ERROR', errorMessage: telegramError }
        });
        return null; // Skip returning this to n8n since it errored
      } else if (targets.length === 0) {
        // Telegram published successfully and no other targets
        await prisma.post.update({
          where: { id: post.id },
          data: { status: 'PUBLISHED' }
        });
        return null; // Do not pass to n8n
      }
    }

    return {
      id: post.id,
      title: post.title,
      content: post.content,
      attachments: post.attachments ? post.attachments.map((a: any) => ({
        url: `http://web:3000${a.url}`,
        type: a.type
      })) : [],
      targets
    }
  }))

  return NextResponse.json(pendingWithUrls.filter(Boolean))
}

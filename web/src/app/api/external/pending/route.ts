import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { isExternalRequest } from '@/lib/externalAuth'
import { decrypt } from '@/lib/encryption'
import { publishToTelegram } from '@/lib/telegram'
import { publishToX } from '@/lib/x'
import { getThreadsAccessToken } from '@/lib/threads'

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

const STALE_PUBLISHING_MS = 60 * 60 * 1000

async function markError(id: string, errorMessage: string) {
  await prisma.post.updateMany({
    where: { id },
    data: { status: 'ERROR', errorMessage }
  })
}

export async function GET(request: Request) {
  if (!isExternalRequest(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Посты, по которым за час так и не пришёл результат, помечаем как ошибку.
  // Повторно их не отправляем: часть площадок могла уже получить публикацию.
  await prisma.post.updateMany({
    where: {
      status: 'PUBLISHING',
      updatedAt: { lt: new Date(Date.now() - STALE_PUBLISHING_MS) }
    },
    data: {
      status: 'ERROR',
      errorMessage: 'Результат публикации не получен. Проверьте площадки перед повторной отправкой.'
    }
  })

  const due = await prisma.post.findMany({
    where: {
      status: 'SCHEDULED',
      scheduledAt: { lte: new Date() }
    },
    select: { id: true }
  })

  // Забираем пост из очереди до отправки: параллельный или следующий запуск его уже не получит.
  const claimedIds: string[] = []
  for (const { id } of due) {
    const { count } = await prisma.post.updateMany({
      where: { id, status: 'SCHEDULED' },
      data: { status: 'PUBLISHING', errorMessage: null }
    })
    if (count === 1) claimedIds.push(id)
  }

  const pending = await prisma.post.findMany({
    where: { id: { in: claimedIds } },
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
    try {
      const skipped: string[] = [];
      // Площадки, на которые приложение отправляет само, без n8n
      let sentDirectly = 0;

      const targets = (await Promise.all(post.channels.map(async (pc: any) => {
        const channel = pc.channel
        const connection = channel.socialConnection

        // SaaS Policy: требуем реальный OAuth-токен из БД
        if (!connection || !connection.accessToken) {
          console.warn(`[SaaS Policy] Пропуск канала "${channel.name}" (${channel.id}): отсутствует OAuth-токен.`)
          skipped.push(`${channel.name}: нет подключения`)
          return null
        }

        if (channel.platform === 'TELEGRAM') {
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
            sentDirectly++;
          } catch (e: any) {
            skipped.push(`Telegram: ${e.message || 'Unknown Telegram Error'}`)
          }
          return null; // Do not pass to n8n
        }

        if (channel.platform === 'X') {
          try {
            const tweetId = await publishToX(post, connection.id)
            sentDirectly++
            await prisma.post.updateMany({ where: { id: post.id }, data: { externalPostId: tweetId } })
          } catch (e: any) {
            skipped.push(`X: ${e.message || 'неизвестная ошибка'}`)
          }
          return null
        }

        // Для Google-сервисов (GMAIL и YOUTUBE):
        // В БД хранится зашифрованный refresh_token. Перед отправкой в n8n
        // получаем свежий access_token (живёт ~1 час) через Google OAuth 2.0
        if (channel.platform === 'GMAIL' || channel.platform === 'YOUTUBE') {
          const freshAccessToken = await refreshGoogleAccessToken(connection.accessToken)
          if (!freshAccessToken) {
            console.warn(`[Google/${channel.platform}] Пропуск канала "${channel.name}": не удалось обновить access_token. refresh_token мог устареть — требуется повторная авторизация.`)
            skipped.push(`${channel.name}: требуется повторная авторизация`)
            return null
          }
          return {
            platform: channel.platform,
            accessToken: freshAccessToken, // свежий, живёт ~1 час
            accountId: connection.providerId  // email пользователя
          }
        }

        if (channel.platform === 'THREADS') {
          try {
            return {
              platform: channel.platform,
              accessToken: await getThreadsAccessToken(connection.id),
              accountId: connection.providerId
            }
          } catch (e: any) {
            skipped.push(`Threads: ${e.message || 'неизвестная ошибка'}`)
            return null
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

      if (post.channels.length === 0) skipped.push('не выбраны каналы')

      // Пропущенный канал фиксируем как ошибку, остальные всё равно отправляем.
      // Успех из n8n не перезаписывает ERROR (см. update-status).
      if (skipped.length > 0) {
        await markError(post.id, `Не отправлено: ${skipped.join('; ')}`)
      } else if (targets.length === 0 && sentDirectly > 0) {
        // Всё отправлено приложением, для n8n ничего не осталось
        await prisma.post.updateMany({
          where: { id: post.id },
          data: { status: 'PUBLISHED' }
        })
      }

      if (targets.length === 0) return null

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
    } catch (e: any) {
      console.error(`[pending] Ошибка подготовки поста ${post.id}:`, e)
      await markError(post.id, e.message || 'Unknown error')
      return null
    }
  }))

  return NextResponse.json(pendingWithUrls.filter(Boolean))
}

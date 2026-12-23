import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { isExternalRequest } from '@/lib/externalAuth'
import { decrypt } from '@/lib/encryption'
import { publishToTelegram } from '@/lib/telegram'
import { publishToX } from '@/lib/x'
import { getThreadsAccessToken } from '@/lib/threads'
import { channelFailed, channelPublished, failPost, finishPost } from '@/lib/postStatus'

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
      signal: AbortSignal.timeout(30_000)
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

interface Target {
  channelId: string
  platform: string
  accessToken: string
  accountId: string
}

// Telegram и X приложение отправляет само; остальным готовит данные для n8n
async function handleChannel(post: any, channel: any): Promise<Target | null> {
  const connection = channel.socialConnection

  // SaaS Policy: требуем реальный OAuth-токен из БД
  if (!connection || !connection.accessToken) throw new Error('нет подключения')

  const target = (accessToken: string): Target => ({
    channelId: channel.id,
    platform: channel.platform,
    accessToken,
    accountId: connection.providerId
  })

  switch (channel.platform) {
    case 'TELEGRAM': {
      const botToken = decrypt(connection.accessToken)
      if (!botToken) throw new Error('не удалось расшифровать токен')
      await publishToTelegram(post, {
        id: channel.id,
        name: channel.name,
        platform: channel.platform,
        n8nTargetId: channel.n8nTargetId,
        socialConnection: { accessToken: botToken, providerId: connection.providerId }
      })
      await channelPublished(post.id, channel.id)
      return null
    }
    case 'X': {
      const tweetId = await publishToX(post, connection.id)
      await channelPublished(post.id, channel.id, tweetId)
      return null
    }
    case 'THREADS':
      return target(await getThreadsAccessToken(connection.id))
    case 'GMAIL':
    case 'YOUTUBE': {
      // В БД хранится зашифрованный refresh_token, access_token (около часа) получаем перед отправкой
      const fresh = await refreshGoogleAccessToken(connection.accessToken)
      if (!fresh) throw new Error('требуется повторная авторизация')
      return target(fresh)
    }
    default:
      return target(decrypt(connection.accessToken))
  }
}

export async function GET(request: Request) {
  if (!isExternalRequest(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Посты, по которым за час так и не пришёл результат, помечаем как ошибку.
  // Повторно их не отправляем: часть площадок могла уже получить публикацию.
  const stale = await prisma.post.findMany({
    where: { status: 'PUBLISHING', updatedAt: { lt: new Date(Date.now() - STALE_PUBLISHING_MS) } },
    select: { id: true }
  })
  for (const { id } of stale) {
    await failPost(id, 'Результат не получен. Проверьте площадку перед повторной отправкой')
  }

  const due = await prisma.post.findMany({
    where: { status: 'SCHEDULED', scheduledAt: { lte: new Date() } },
    select: { id: true }
  })

  // Забираем пост из очереди до отправки: параллельный или следующий запуск его уже не получит.
  const claimedIds: string[] = []
  for (const { id } of due) {
    const { count } = await prisma.post.updateMany({
      where: { id, status: 'SCHEDULED' },
      data: { status: 'PUBLISHING', errorMessage: null }
    })
    if (count !== 1) continue
    // Каналы, где пост уже вышел, повторно не трогаем
    await prisma.postChannel.updateMany({
      where: { postId: id, status: { not: 'PUBLISHED' } },
      data: { status: 'SENDING', errorMessage: null }
    })
    claimedIds.push(id)
  }

  const pending = await prisma.post.findMany({
    where: { id: { in: claimedIds } },
    include: {
      channels: { include: { channel: { include: { socialConnection: true } } } },
      attachments: true
    }
  })

  const pendingWithUrls = await Promise.all(pending.map(async (post: any) => {
    try {
      if (post.channels.length === 0) {
        await failPost(post.id, 'Не выбраны каналы')
        return null
      }

      const targets = (await Promise.all(
        post.channels
          .filter((pc: any) => pc.status === 'SENDING')
          .map(async (pc: any) => {
            try {
              return await handleChannel(post, pc.channel)
            } catch (e: any) {
              console.error(`[pending] Пост ${post.id}, канал "${pc.channel.name}":`, e)
              await channelFailed(post.id, pc.channelId, e.message || 'неизвестная ошибка')
              return null
            }
          })
      )).filter(Boolean)

      // Если отправлять было нечего (всё уже вышло), пост сразу получает итоговый статус
      await finishPost(post.id)
      if (targets.length === 0) return null

      return {
        id: post.id,
        title: post.title,
        content: post.content,
        attachments: post.attachments.map((a: any) => ({ url: `http://web:3000${a.url}`, type: a.type })),
        targets
      }
    } catch (e: any) {
      console.error(`[pending] Ошибка подготовки поста ${post.id}:`, e)
      await failPost(post.id, e.message || 'неизвестная ошибка')
      return null
    }
  }))

  return NextResponse.json(pendingWithUrls.filter(Boolean))
}

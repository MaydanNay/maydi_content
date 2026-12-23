import { NextResponse } from 'next/server'
import { channelFailed, channelPublished } from '@/lib/postStatus'
import { isExternalRequest } from '@/lib/externalAuth'

export async function POST(request: Request) {
  // Проверка секретного ключа
  if (!isExternalRequest(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const body = await request.json()
    const { postId, channelId, status, errorMessage } = body

    if (!postId || !channelId || !status) {
      return NextResponse.json({ error: 'postId, channelId and status are required' }, { status: 400 })
    }

    if (status !== 'PUBLISHED' && status !== 'ERROR') {
      return NextResponse.json({ error: 'status must be PUBLISHED or ERROR' }, { status: 400 })
    }

    if (status === 'PUBLISHED') await channelPublished(postId, channelId)
    else await channelFailed(postId, channelId, errorMessage || 'ошибка публикации')

    console.log(`[Webhook] Пост ${postId}, канал ${channelId}: ${status}`)

    return NextResponse.json({ success: true })
  } catch (error: any) {
    console.error('[Webhook] Ошибка при обновлении статуса поста:', error)
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 })
  }
}

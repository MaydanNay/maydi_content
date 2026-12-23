import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function POST(request: Request) {
  // Проверка секретного ключа
  const apiKey = request.headers.get('X-API-Key')
  if (apiKey !== process.env.EXTERNAL_API_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const body = await request.json()
    const { postId, status, errorMessage } = body

    if (!postId || !status) {
      return NextResponse.json({ error: 'postId and status are required' }, { status: 400 })
    }

    if (status !== 'PUBLISHED' && status !== 'ERROR') {
      return NextResponse.json({ error: 'status must be PUBLISHED or ERROR' }, { status: 400 })
    }

    // Обновляем статус поста в БД.
    // Успех одной площадки не должен скрывать ошибку другой, поэтому ERROR не перезаписываем.
    await prisma.post.updateMany({
      where: status === 'PUBLISHED' ? { id: postId, status: { not: 'ERROR' } } : { id: postId },
      data: status === 'ERROR'
        ? { status, errorMessage: errorMessage || 'Ошибка публикации' }
        : { status }
    })

    console.log(`[Webhook] Пост ${postId} успешно переведён в статус ${status}`)

    return NextResponse.json({ success: true })
  } catch (error: any) {
    console.error('[Webhook] Ошибка при обновлении статуса поста:', error)
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 })
  }
}

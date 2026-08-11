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
    const { postId, status } = body

    if (!postId || !status) {
      return NextResponse.json({ error: 'postId and status are required' }, { status: 400 })
    }

    // Обновляем статус поста в БД
    const updatedPost = await prisma.post.update({
      where: { id: postId },
      data: { status }
    })

    console.log(`[Webhook] Пост ${postId} успешно переведён в статус ${status}`)

    return NextResponse.json({ success: true, post: updatedPost })
  } catch (error: any) {
    console.error('[Webhook] Ошибка при обновлении статуса поста:', error)
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 })
  }
}

import { prisma } from '@/lib/prisma'

// Статус канала поста: PENDING (не отправляли) -> SENDING -> PUBLISHED или ERROR.
// Статус самого поста складывается из статусов его каналов.

export async function channelPublished(postId: string, channelId: string, externalPostId?: string) {
  await prisma.postChannel.updateMany({
    where: { postId, channelId },
    data: { status: 'PUBLISHED', errorMessage: null, ...(externalPostId ? { externalPostId } : {}) }
  })
  await finishPost(postId)
}

export async function channelFailed(postId: string, channelId: string, errorMessage: string) {
  // Уже вышедший пост ошибкой не перезаписываем
  await prisma.postChannel.updateMany({
    where: { postId, channelId, status: { not: 'PUBLISHED' } },
    data: { status: 'ERROR', errorMessage }
  })
  await finishPost(postId)
}

// Все каналы, которые ещё отправляются, помечаем ошибкой
export async function failPost(postId: string, errorMessage: string) {
  await prisma.postChannel.updateMany({
    where: { postId, status: 'SENDING' },
    data: { status: 'ERROR', errorMessage }
  })
  await prisma.post.updateMany({
    where: { id: postId, status: 'PUBLISHING' },
    data: { status: 'ERROR', errorMessage }
  })
}

// Переводит пост в итоговый статус, когда ни один канал больше не отправляется.
// Оба обновления условные, поэтому одновременные ответы от площадок не мешают друг другу.
export async function finishPost(postId: string) {
  // ERROR тоже пересматриваем: ответ площадки мог прийти после тайм-аута
  const open = { id: postId, status: { in: ['PUBLISHING', 'ERROR'] } }

  await prisma.post.updateMany({
    where: { ...open, channels: { some: {}, every: { status: 'PUBLISHED' } } },
    data: { status: 'PUBLISHED', errorMessage: null }
  })

  const failed = await prisma.postChannel.findMany({
    where: { postId, status: 'ERROR' },
    include: { channel: true }
  })
  if (failed.length === 0) return

  await prisma.post.updateMany({
    where: { ...open, channels: { none: { status: 'SENDING' } } },
    data: {
      status: 'ERROR',
      errorMessage: failed.map(f => `${f.channel.name}: ${f.errorMessage}`).join('; ')
    }
  })
}

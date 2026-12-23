import { prisma } from '@/lib/prisma'

// Сообщение в Telegram о посте, который не вышел. Бот и чат задаются в .env,
// отдельно от каналов публикации. Сбой уведомления не должен мешать отправке.
export async function notifyPostFailed(postId: string) {
  const token = process.env.ALERT_TELEGRAM_BOT_TOKEN
  const chatId = process.env.ALERT_TELEGRAM_CHAT_ID
  if (!token || !chatId) return

  try {
    const post = await prisma.post.findUnique({
      where: { id: postId },
      include: { channels: { include: { channel: true } } }
    })
    if (!post) return

    const name = (post.title || post.content || 'без текста').replace(/\s+/g, ' ').slice(0, 80)
    const failed = post.channels.filter(c => c.status === 'ERROR')
    const published = post.channels.filter(c => c.status === 'PUBLISHED')
    const appUrl = process.env.NEXT_PUBLIC_APP_URL

    const text = [
      `⚠️ Пост не вышел: «${name}»`,
      ...(failed.length
        ? failed.map(c => `✗ ${c.channel.name}: ${(c.errorMessage || 'ошибка публикации').slice(0, 300)}`)
        : [post.errorMessage || 'ошибка публикации']),
      published.length ? `✓ Вышел: ${published.map(c => c.channel.name).join(', ')}` : '',
      appUrl || ''
    ].filter(Boolean).join('\n').slice(0, 4096)

    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal: AbortSignal.timeout(5000)
    })
    if (!response.ok) console.error(`[notify] Telegram ответил ${response.status}`)
  } catch (error) {
    // Без деталей запроса: в адресе лежит токен бота
    console.error('[notify] Не удалось отправить уведомление:', error instanceof Error ? error.name : error)
  }
}

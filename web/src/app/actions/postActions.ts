'use server'

import { prisma } from '@/lib/prisma'
import { revalidatePath } from 'next/cache'
import { syncCalendarEvent } from '@/lib/googleCalendar'
import { generateText } from 'ai'
import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { createOpenAI } from '@ai-sdk/openai'
import { writeFile, mkdir } from 'fs/promises'
import { join } from 'path'
import { randomUUID } from 'crypto'
import { getCurrentUser } from './authActions'
import { checkPost } from '@/lib/limits'

const google = createGoogleGenerativeAI({
  apiKey: process.env.GEMINI_API_KEY || ''
})

export async function getPostsByMonth(year: number, month: number) {
  const session = await getCurrentUser()
  if (!session) return []

  const start = new Date(year, month, 1)
  const end = new Date(year, month + 1, 0, 23, 59, 59, 999)

  const whereClause: any = {
    OR: [
      { scheduledAt: { gte: start, lte: end } },
      { scheduledAt: null, createdAt: { gte: start, lte: end } }
    ]
  }

  if (session.role !== 'ADMIN') {
    whereClause.userId = session.userId
  }

  return await prisma.post.findMany({
    where: whereClause,
    include: {
      channels: {
        include: {
          channel: true
        }
      },
      attachments: true
    },
    orderBy: {
      createdAt: 'asc'
    }
  })
}

export async function getChannels() {
  const session = await getCurrentUser()
  if (!session) return []

  const whereClause = session.role === 'ADMIN' ? {} : { userId: session.userId }

  return await prisma.channel.findMany({
    where: whereClause,
    orderBy: [
      { userId: 'asc' },
      { platform: 'asc' }
    ]
  })
}

export async function upsertPost(data: any): Promise<{ error?: string }> {
  const session = await getCurrentUser()
  if (!session) return { error: 'Войдите в аккаунт заново' }

  if (data.status === 'SCHEDULED' && !data.scheduledAt) {
    return { error: 'Укажите дату и время публикации' }
  }

  if (!['DRAFT', 'SCHEDULED'].includes(data.status)) {
    return { error: 'Недопустимый статус' }
  }

  const { id, channelIds, attachments } = data
  // Берём только поля редактора: остальное клиент задавать не должен
  const rest = {
    title: data.title,
    content: data.content,
    status: data.status,
    source: data.source,
    aiPrompt: data.aiPrompt,
    scheduledAt: data.scheduledAt
  }
  if (attachments?.some((a: any) => !/^\/api\/uploads\/[0-9a-f-]{36}\.[^./\\]+$/i.test(a.url))) {
    return { error: 'Недопустимое вложение' }
  }
  // Участник может публиковать только в свои каналы
  if (session.role !== 'ADMIN' && channelIds?.length) {
    const own = await prisma.channel.count({ where: { id: { in: channelIds }, userId: session.userId } })
    if (own !== new Set(channelIds).size) return { error: 'Нет доступа' }
  }
  let updatedPost;

  if (data.status === 'SCHEDULED') {
    const channels = await prisma.channel.findMany({ where: { id: { in: channelIds || [] } } })
    // При повторе после ошибки уже вышедшие каналы не отправляются и не проверяются
    const published = id
      ? await prisma.postChannel.findMany({ where: { postId: id, status: 'PUBLISHED', post: { status: { not: 'PUBLISHED' } } } })
      : []
    const toSend = channels.filter(c => !published.some(p => p.channelId === c.id))
    const problems = channels.length && !toSend.length
      ? []
      : checkPost({ content: data.content || '', attachments: attachments || [] }, toSend)
    if (problems.length) return { error: problems.join('. ') }
  }

  if (id) {
    const existing = await prisma.post.findUnique({ where: { id } })
    // Уже вышедший пост, который планируют заново, отправляется во все каналы.
    // У поста с ошибкой статусы сохраняются: повтор пойдёт только туда, где он не вышел.
    const resendAll = existing?.status === 'PUBLISHED'
    // Проверка прав на редактирование
    if (session.role !== 'ADMIN' && existing?.userId !== session.userId) {
      return { error: 'Нет доступа' }
    }
    // Сохранение вернуло бы пост в очередь и отправило его второй раз
    if (existing?.status === 'PUBLISHING') {
      return { error: 'Пост сейчас публикуется. Дождитесь результата.' }
    }

    updatedPost = await prisma.post.update({
      where: { id, status: { not: 'PUBLISHING' } },
      data: {
        ...rest,
        errorMessage: null,
        channels: {
          // Оставшиеся каналы не пересоздаём, чтобы не потерять их статусы
          deleteMany: { channelId: { notIn: channelIds || [] } },
          upsert: (channelIds || []).map((cId: string) => ({
            where: { postId_channelId: { postId: id, channelId: cId } },
            create: { channelId: cId },
            update: resendAll ? { status: 'PENDING', errorMessage: null, externalPostId: null } : {}
          }))
        },
        attachments: {
          deleteMany: {},
          create: attachments?.map((a: any) => ({
            url: a.url,
            type: a.type
          })) || []
        }
      }
    }).catch((e: any) => {
      // Очередь забрала пост между проверкой и сохранением
      if (e.code === 'P2025') return null
      throw e
    })
    if (!updatedPost) return { error: 'Пост сейчас публикуется. Дождитесь результата.' }
  } else {
    updatedPost = await prisma.post.create({
      data: {
        ...rest,
        userId: session.userId,
        channels: {
          create: channelIds?.map((cId: string) => ({
            channel: { connect: { id: cId } }
          })) || []
        },
        attachments: {
          create: attachments?.map((a: any) => ({
            url: a.url,
            type: a.type
          })) || []
        }
      }
    })
  }

  // Синхронизация с календарем при создании/редактировании
  if (updatedPost.status === 'SCHEDULED' && updatedPost.scheduledAt) {
    const newGoogleEventId = await syncCalendarEvent({
      postId: updatedPost.id,
      userId: updatedPost.userId,
      content: updatedPost.content,
      scheduledAt: updatedPost.scheduledAt,
      googleEventId: updatedPost.googleEventId
    })
    
    if (newGoogleEventId && newGoogleEventId !== updatedPost.googleEventId) {
      await prisma.post.update({
        where: { id: updatedPost.id },
        data: { googleEventId: newGoogleEventId }
      })
    }
  } else if (updatedPost.googleEventId) {
    // Если статус изменился (например, сняли с публикации), удаляем из календаря
    await syncCalendarEvent({
      postId: updatedPost.id,
      userId: updatedPost.userId,
      content: updatedPost.content,
      scheduledAt: updatedPost.scheduledAt || new Date(),
      googleEventId: updatedPost.googleEventId,
      isDelete: true
    })
    await prisma.post.update({
      where: { id: updatedPost.id },
      data: { googleEventId: null }
    })
  }

  revalidatePath('/')
  return {}
}

export async function deletePost(id: string) {
  const session = await getCurrentUser()
  if (!session) throw new Error('Unauthorized')

  const existing = await prisma.post.findUnique({ where: { id } })
  if (!existing) return

  if (session.role !== 'ADMIN' && existing.userId !== session.userId) {
    throw new Error('Forbidden')
  }

  if (existing.googleEventId) {
    await syncCalendarEvent({
      postId: id,
      userId: existing.userId,
      content: existing.content,
      scheduledAt: existing.scheduledAt || new Date(),
      googleEventId: existing.googleEventId,
      isDelete: true
    })
  }

  await prisma.post.delete({ where: { id } })
  revalidatePath('/')
}

export async function updatePostDate(id: string, newDate: Date) {
  const session = await getCurrentUser()
  if (!session) throw new Error('Unauthorized')

  const existing = await prisma.post.findUnique({ where: { id } })
  if (!existing) throw new Error('Not found')
  
  if (session.role !== 'ADMIN' && existing.userId !== session.userId) {
    throw new Error('Forbidden')
  }

  const updated = await prisma.post.update({
    where: { id },
    data: { scheduledAt: newDate }
  })

  // Синхронизация с календарем Гугла при драг-н-дропе
  if (updated.status === 'SCHEDULED' || updated.googleEventId) {
    const newGoogleEventId = await syncCalendarEvent({
      postId: updated.id,
      userId: updated.userId,
      content: updated.content,
      scheduledAt: updated.scheduledAt!,
      googleEventId: updated.googleEventId
    })
    
    if (newGoogleEventId && newGoogleEventId !== updated.googleEventId) {
      await prisma.post.update({
        where: { id: updated.id },
        data: { googleEventId: newGoogleEventId }
      })
    }
  }
  revalidatePath('/')
}

export async function generatePost(prompt: string, format: string, aiModel: string = 'gemini'): Promise<{ text?: string; error?: string }> {
  if (!(await getCurrentUser())) return { error: 'Войдите в аккаунт заново' }

  let systemPrompt = `Ты — Senior Full-Stack разработчик и фаундер AI-студии maydi. Напиши пост для соцсетей на основе тезисов пользователя.
Формат, стиль и язык: ${format}.
Строгие правила: пиши лаконично, структурированно, без воды и клише. Если формат требует английского - пиши на английском. Если указан Twitter/X - делай коротко. Если LinkedIn - профессионально, но живо. В конце мягкий Call-to-Action.`

  let selectedModel;
  if (aiModel === 'gemini') {
    if (!process.env.GEMINI_API_KEY) return { error: 'GEMINI_API_KEY не настроен в .env файле' }
    selectedModel = google('gemini-1.5-pro-latest')
  } else {
    if (!process.env.OPENAI_API_KEY) return { error: 'OPENAI_API_KEY не настроен в .env файле' }
    const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY })
    
    // Маппинг запрошенных названий (5.4) на реальные модели OpenAI (4o)
    let actualModelName = aiModel;
    if (aiModel === 'gpt-5.4') actualModelName = 'gpt-4o';
    else if (aiModel === 'gpt-5.4-mini') actualModelName = 'gpt-4o-mini';
    else if (aiModel === 'gpt-5.4-nano') actualModelName = 'gpt-3.5-turbo';
    
    selectedModel = openai(actualModelName)
  }

  try {
    const { text } = await generateText({
      model: selectedModel,
      system: systemPrompt,
      prompt: prompt
    })
    return { text }
  } catch (e: any) {
    console.error('[AI] Ошибка генерации:', e)
    return { error: e.message || 'Сервис генерации не ответил' }
  }
}

export async function uploadMedia(formData: FormData) {
  if (!(await getCurrentUser())) throw new Error('Unauthorized')

  const file = formData.get('file') as File
  if (!file) {
    throw new Error('No file provided')
  }

  const bytes = await file.arrayBuffer()
  const buffer = Buffer.from(bytes)

  const extension = file.name.split('.').pop()
  const filename = `${randomUUID()}.${extension}`
  
  // Persistent storage directory in Docker volume
  const uploadDir = '/app/data/uploads'
  const filePath = join(uploadDir, filename)
  
  try { await mkdir(uploadDir, { recursive: true }) } catch (e) {}

  await writeFile(filePath, buffer)
  
  let mediaType = 'FILE'
  if (file.type.startsWith('image/')) mediaType = 'IMAGE'
  else if (file.type.startsWith('video/')) mediaType = 'VIDEO'

  return {
    mediaPath: `/api/uploads/${filename}`,
    mediaType
  }
}

'use server'

import { prisma } from '@/lib/prisma'
import { revalidatePath } from 'next/cache'
import { getSession } from '@/lib/auth'
import { encrypt } from '@/lib/encryption'

export async function getChannels() {
  try {
    const session = await getSession()
    if (!session) return []

    const where = session.role === 'ADMIN' ? {} : { userId: session.userId }
    
    const channels = await prisma.channel.findMany({
      where,
      orderBy: { name: 'asc' },
      include: {
        user: {
          select: { username: true }
        }
      }
    })
    return channels
  } catch (error) {
    console.error('Error fetching channels:', error)
    return []
  }
}

export async function createChannel(data: { name: string; platform: string; userId?: string; n8nTargetId: string }) {
  try {
    const session = await getSession()
    if (!session) return { success: false, error: 'Unauthorized' }

    const ownerId = (session.role === 'ADMIN' && data.userId) ? data.userId : session.userId

    const channel = await prisma.channel.create({
      data: {
        name: data.name,
        platform: data.platform,
        userId: ownerId,
        n8nTargetId: data.n8nTargetId || `${data.platform.toLowerCase()}_${Date.now()}`
      }
    })
    revalidatePath('/')
    return { success: true, channel }
  } catch (error) {
    console.error('Error creating channel:', error)
    return { success: false, error: 'Failed to create channel' }
  }
}

export async function updateChannel(id: string, data: { name: string; platform: string; userId?: string; n8nTargetId: string }) {
  try {
    const session = await getSession()
    if (!session) return { success: false, error: 'Unauthorized' }
    
    const updateData: any = {
      name: data.name,
      platform: data.platform,
      n8nTargetId: data.n8nTargetId || `${data.platform.toLowerCase()}_${Date.now()}`
    }

    if (session.role !== 'ADMIN') {
      const existing = await prisma.channel.findUnique({ where: { id } })
      if (!existing || existing.userId !== session.userId) {
        return { success: false, error: 'Forbidden' }
      }
    } else if (data.userId) {
      updateData.userId = data.userId
    }

    // Токен подключения нельзя переносить на другую площадку или чужому пользователю
    const current = await prisma.channel.findUnique({ where: { id } })
    if (current?.socialConnectionId && (current.platform !== data.platform || (updateData.userId && updateData.userId !== current.userId))) {
      return { success: false, error: 'У подключённого канала нельзя менять платформу и владельца. Создайте новый.' }
    }

    const channel = await prisma.channel.update({
      where: { id },
      data: updateData
    })
    revalidatePath('/')
    return { success: true, channel }
  } catch (error) {
    console.error('Error updating channel:', error)
    return { success: false, error: 'Failed to update channel' }
  }
}

export async function deleteChannel(id: string) {
  try {
    const session = await getSession()
    if (!session) return { success: false, error: 'Unauthorized' }

    if (session.role !== 'ADMIN') {
      const existing = await prisma.channel.findUnique({ where: { id } })
      if (!existing || existing.userId !== session.userId) {
        return { success: false, error: 'Forbidden' }
      }
    }

    await prisma.channel.delete({
      where: { id }
    })
    revalidatePath('/')
    return { success: true }
  } catch (error) {
    console.error('Error deleting channel:', error)
    return { success: false, error: 'Failed to delete channel' }
  }
}

export async function connectTelegram(data: { name: string; botToken: string; chatId: string; n8nTargetId: string }) {
  try {
    const session = await getSession()
    if (!session) return { success: false, error: 'Unauthorized' }

    // Шифруем токен перед сохранением
    const encryptedToken = encrypt(data.botToken)

    // Создаем SocialConnection
    const connection = await prisma.socialConnection.create({
      data: {
        userId: session.userId,
        provider: 'TELEGRAM',
        providerId: data.chatId,
        accessToken: encryptedToken,
      }
    })

    // Создаем привязанный Channel
    const channel = await prisma.channel.create({
      data: {
        name: data.name,
        platform: 'TELEGRAM',
        userId: session.userId,
        n8nTargetId: data.n8nTargetId || `telegram_${Date.now()}`,
        socialConnectionId: connection.id
      }
    })

    revalidatePath('/')
    return { success: true, channel }
  } catch (error: any) {
    console.error('Error connecting Telegram:', error)
    if (error.code === 'P2002') {
      return { success: false, error: 'Этот n8n Target ID уже занят. Придумайте другой.' }
    }
    return { success: false, error: 'Failed to connect Telegram' }
  }
}

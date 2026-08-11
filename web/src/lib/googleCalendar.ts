import { prisma } from './prisma'
import { decrypt } from './encryption'

// Обновляет access_token из refresh_token для Google Calendar
async function getCalendarAccessToken(userId: string): Promise<string | null> {
  const connection = await prisma.socialConnection.findFirst({
    where: { userId, provider: 'GOOGLE_CALENDAR' }
  })

  if (!connection || !connection.accessToken) return null

  // В accessToken хранится зашифрованный refresh_token
  const refreshToken = decrypt(connection.accessToken)
  if (!refreshToken) return null

  const clientId = process.env.GOOGLE_CLIENT_ID
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET

  if (!clientId || !clientSecret) return null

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
    if (!response.ok || !data.access_token) return null

    return data.access_token
  } catch (err) {
    console.error('[Google Calendar] Ошибка обновления токена:', err)
    return null
  }
}

interface CalendarSyncOptions {
  postId: string
  userId: string
  content: string
  scheduledAt: Date
  googleEventId?: string | null
  isDelete?: boolean
}

export async function syncCalendarEvent({
  postId,
  userId,
  content,
  scheduledAt,
  googleEventId,
  isDelete = false
}: CalendarSyncOptions): Promise<string | null> {
  try {
    const accessToken = await getCalendarAccessToken(userId)
    if (!accessToken) return googleEventId || null // У юзера не подключен календарь или токен невалиден

    const baseUrl = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'

    if (isDelete) {
      if (googleEventId) {
        await fetch(`${baseUrl}/${googleEventId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${accessToken}` }
        })
      }
      return null
    }

    // Подготовка данных события (продолжительность 30 минут)
    const endDateTime = new Date(scheduledAt.getTime() + 30 * 60000)
    
    const eventPayload = {
      summary: `SaaS Post: ${content.substring(0, 30)}...`,
      description: content,
      start: { dateTime: scheduledAt.toISOString() },
      end: { dateTime: endDateTime.toISOString() }
    }

    if (googleEventId) {
      // Обновление существующего события
      const res = await fetch(`${baseUrl}/${googleEventId}`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(eventPayload)
      })
      
      if (!res.ok) {
        // Если событие было удалено вручную, создадим новое
        if (res.status === 404) {
           return await createNewEvent(baseUrl, accessToken, eventPayload)
        }
        console.error('[Google Calendar] Ошибка обновления ивента:', await res.text())
      }
      return googleEventId
    } else {
      // Создание нового события
      return await createNewEvent(baseUrl, accessToken, eventPayload)
    }
  } catch (error) {
    console.error('[Google Calendar] Ошибка синхронизации:', error)
    return googleEventId || null
  }
}

async function createNewEvent(baseUrl: string, accessToken: string, payload: any): Promise<string | null> {
  const res = await fetch(baseUrl, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  })
  
  if (res.ok) {
    const data = await res.json()
    return data.id
  } else {
    console.error('[Google Calendar] Ошибка создания ивента:', await res.text())
    return null
  }
}

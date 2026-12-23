import fs from 'fs'
import path from 'path'
import { prisma } from '@/lib/prisma'
import { encrypt, decrypt } from '@/lib/encryption'

const X_API = 'https://api.x.com/2'
const CHUNK_SIZE = 4 * 1024 * 1024 // лимит сегмента в JSON-запросе
const PROCESSING_TIMEOUT_MS = 2 * 60 * 1000

interface Attachment {
  url: string // /api/uploads/filename.ext
  type: string // IMAGE, VIDEO, FILE
}

interface XTokens {
  access_token: string
  refresh_token?: string
  expires_in: number
}

export async function requestXToken(params: Record<string, string>): Promise<XTokens> {
  const clientId = process.env.X_CLIENT_ID
  const clientSecret = process.env.X_CLIENT_SECRET
  if (!clientId || !clientSecret) throw new Error('X_CLIENT_ID и X_CLIENT_SECRET не настроены')

  const response = await fetch(`${X_API}/oauth2/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`
    },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(30_000)
  })
  const data = await response.json()
  if (!response.ok || !data.access_token) {
    throw new Error(`X отклонил авторизацию: ${data.error_description || data.error || response.status}`)
  }
  return data
}

// Refresh token у X одноразовый, поэтому одновременные посты должны обновлять его по очереди.
const refreshing = new Map<string, Promise<string>>()

export function getXAccessToken(connectionId: string): Promise<string> {
  let pending = refreshing.get(connectionId)
  if (!pending) {
    pending = loadAccessToken(connectionId).finally(() => refreshing.delete(connectionId))
    refreshing.set(connectionId, pending)
  }
  return pending
}

async function loadAccessToken(connectionId: string): Promise<string> {
  const connection = await prisma.socialConnection.findUniqueOrThrow({ where: { id: connectionId } })
  const expiresSoon = !connection.expiresAt || connection.expiresAt.getTime() < Date.now() + 5 * 60 * 1000
  if (!expiresSoon) return decrypt(connection.accessToken)

  const refreshToken = connection.refreshToken ? decrypt(connection.refreshToken) : ''
  if (!refreshToken) throw new Error('Требуется повторная авторизация в X')

  const tokens = await requestXToken({ grant_type: 'refresh_token', refresh_token: refreshToken })
  await prisma.socialConnection.update({
    where: { id: connectionId },
    data: {
      accessToken: encrypt(tokens.access_token),
      refreshToken: encrypt(tokens.refresh_token || refreshToken),
      expiresAt: new Date(Date.now() + tokens.expires_in * 1000)
    }
  })
  return tokens.access_token
}

async function xRequest(token: string, url: string, body?: unknown) {
  const response = await fetch(`${X_API}${url}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(120_000)
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data.detail || data.errors?.[0]?.message || data.title || `HTTP ${response.status}`)
  }
  return data
}

function readUpload(url: string) {
  const filename = url.split('/').pop() || ''
  const extension = filename.split('.').pop()?.toLowerCase() || ''
  return { extension, buffer: fs.readFileSync(path.join('/app/data/uploads', filename)) }
}

async function uploadImage(token: string, attachment: Attachment): Promise<string> {
  const { extension, buffer } = readUpload(attachment.url)
  const { data } = await xRequest(token, '/media/upload', {
    media: buffer.toString('base64'),
    media_category: extension === 'gif' ? 'tweet_gif' : 'tweet_image'
  })
  return data.id
}

async function uploadVideo(token: string, attachment: Attachment): Promise<string> {
  const { extension, buffer } = readUpload(attachment.url)
  const init = await xRequest(token, '/media/upload/initialize', {
    media_category: 'tweet_video',
    media_type: extension === 'mov' ? 'video/quicktime' : 'video/mp4',
    total_bytes: buffer.length
  })
  const id: string = init.data.id

  for (let i = 0; i * CHUNK_SIZE < buffer.length; i++) {
    await xRequest(token, `/media/upload/${id}/append`, {
      media: buffer.subarray(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE).toString('base64'),
      segment_index: i
    })
  }

  let info = (await xRequest(token, `/media/upload/${id}/finalize`, {})).data.processing_info
  const deadline = Date.now() + PROCESSING_TIMEOUT_MS
  while (info && info.state !== 'succeeded') {
    if (info.state === 'failed') throw new Error(info.error?.message || 'X не смог обработать видео')
    if (Date.now() > deadline) throw new Error('X слишком долго обрабатывает видео')
    await new Promise(resolve => setTimeout(resolve, (info.check_after_secs || 5) * 1000))
    info = (await xRequest(token, `/media/upload?command=STATUS&media_id=${id}`)).data.processing_info
  }
  return id
}

export async function publishToX(
  post: { content: string; attachments?: Attachment[] },
  connectionId: string
): Promise<string> {
  const attachments = post.attachments || []
  const images = attachments.every(a => a.type === 'IMAGE') && attachments.length <= 4
  const video = attachments.length === 1 && attachments[0].type === 'VIDEO'
  if (attachments.length > 0 && !images && !video) {
    throw new Error('поддерживается до 4 фото или одно видео')
  }

  const token = await getXAccessToken(connectionId)
  const mediaIds: string[] = []
  for (const attachment of attachments) {
    mediaIds.push(video ? await uploadVideo(token, attachment) : await uploadImage(token, attachment))
  }

  const { data } = await xRequest(token, '/tweets', {
    text: post.content,
    ...(mediaIds.length ? { media: { media_ids: mediaIds } } : {})
  })
  return data.id
}

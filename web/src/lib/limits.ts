// Проверка поста перед планированием. Правила повторяют то, что умеет отправка (lib/*, workflow n8n).
// Общий модуль редактора и сервера, поэтому без серверных импортов.

interface ChannelInfo {
  name: string
  platform: string
  socialConnectionId?: string | null
}

interface Draft {
  content: string
  attachments: { type: string }[]
}

// X считает не символы: ссылка всегда 23, эмодзи и иероглифы по 2
export function xLength(text: string): number {
  let length = 0
  const rest = text.normalize('NFC')
    .replace(/https?:\/\/\S+/g, () => { length += 23; return '' })
    .replace(/\p{Extended_Pictographic}(\p{Emoji_Modifier}|\uFE0F)?(\u200D\p{Extended_Pictographic}(\p{Emoji_Modifier}|\uFE0F)?)*|\p{Regional_Indicator}{2}/gu, () => { length += 2; return '' })
  for (const char of rest) {
    const code = char.codePointAt(0)!
    const narrow = code <= 4351 || (code >= 8192 && code <= 8205) || (code >= 8208 && code <= 8223) || (code >= 8242 && code <= 8247)
    length += narrow ? 1 : 2
  }
  return length
}

export function textLength(platform: string, text: string): number {
  return platform === 'X' ? xLength(text) : Array.from(text).length
}

export const TEXT_LIMITS: Record<string, number> = {
  X: 280,
  THREADS: 500,
  LINKEDIN: 3000,
  TELEGRAM: 4096
}

function platformProblems(platform: string, { content, attachments }: Draft): string[] {
  const problems: string[] = []
  const count = attachments.length
  const images = attachments.filter(a => a.type === 'IMAGE').length
  const videos = attachments.filter(a => a.type === 'VIDEO').length
  const hasText = content.trim().length > 0

  const limit = TEXT_LIMITS[platform]
  const length = textLength(platform, content)
  if (limit && length > limit) problems.push(`текст ${length} из ${limit} символов`)

  switch (platform) {
    case 'TELEGRAM':
      if (!hasText && !count) problems.push('нужен текст или вложение')
      if (count > 10) problems.push('не больше 10 вложений')
      break
    case 'X':
      if (!hasText && !count) problems.push('нужен текст или вложение')
      if (count && !(images === count && count <= 4) && !(videos === 1 && count === 1)) {
        problems.push('можно до 4 фото или одно видео')
      }
      break
    case 'THREADS':
      if (!hasText) problems.push('нужен текст')
      if (count) problems.push('вложения не отправляются, только текст')
      break
    case 'LINKEDIN':
      if (!hasText && !count) problems.push('нужен текст или вложение')
      if (count > 1 || count !== images + videos) problems.push('можно только одно фото или видео')
      break
    case 'GMAIL':
      if (!hasText) problems.push('нужен текст')
      if (count) problems.push('вложения в письме не отправляются')
      break
    case 'YOUTUBE': {
      if (count !== 1 || videos !== 1) problems.push('нужно ровно одно видео')
      const bytes = new TextEncoder().encode(content).length
      if (bytes > 5000) problems.push(`описание ${bytes} из 5000 байт`)
      break
    }
    default:
      problems.push('отправка на эту площадку не поддерживается')
  }
  return problems
}

export function checkPost(draft: Draft, channels: ChannelInfo[]): string[] {
  if (channels.length === 0) return ['Выберите хотя бы один канал']

  return channels.flatMap(channel => {
    const problems = platformProblems(channel.platform, draft)
    const supported = !problems.includes('отправка на эту площадку не поддерживается')
    if (supported && !channel.socialConnectionId) problems.unshift('канал не подключён')
    return problems.length ? [`${channel.name}: ${problems.join(', ')}`] : []
  })
}

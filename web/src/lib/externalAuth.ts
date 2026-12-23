import { timingSafeEqual } from 'crypto'
import { requireSecret } from './env'

// Проверка ключа n8n. Без заданного EXTERNAL_API_SECRET не пускаем никого.
export function isExternalRequest(request: Request): boolean {
  const given = Buffer.from(request.headers.get('X-API-Key') || '')
  let expected: Buffer
  try {
    expected = Buffer.from(requireSecret('EXTERNAL_API_SECRET'))
  } catch (error: any) {
    console.error(error.message)
    return false
  }
  return given.length === expected.length && timingSafeEqual(given, expected)
}

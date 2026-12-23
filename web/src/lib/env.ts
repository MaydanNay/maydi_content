// Секреты без значений по умолчанию: репозиторий публичный, и любое значение из кода известно всем.
const PUBLIC_VALUES = new Set([
  'super-secret-key-for-development-only',
  'super-secret-key-must-be-32-chars',
  'my_secret_token_123'
])

export function requireSecret(name: 'JWT_SECRET' | 'ENCRYPTION_KEY' | 'EXTERNAL_API_SECRET'): string {
  const value = process.env[name]
  if (!value || PUBLIC_VALUES.has(value)) {
    throw new Error(`${name} не задан или совпадает с опубликованным значением. Задайте свой в .env`)
  }
  return value
}

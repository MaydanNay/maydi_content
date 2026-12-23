import crypto from 'crypto'
import { requireSecret } from './env'

const ALGORITHM = 'aes-256-cbc'

function getKey(): Buffer {
  const key = Buffer.from(requireSecret('ENCRYPTION_KEY'))
  if (key.length !== 32) throw new Error('ENCRYPTION_KEY должен быть длиной ровно 32 байта')
  return key
}
const IV_LENGTH = 16

export function encrypt(text: string): string {
  if (!text) return ''
  const iv = crypto.randomBytes(IV_LENGTH)
  const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv)
  let encrypted = cipher.update(text, 'utf8', 'hex')
  encrypted += cipher.final('hex')
  return `${iv.toString('hex')}:${encrypted}`
}

export function decrypt(hash: string): string {
  if (!hash) return ''
  const parts = hash.split(':')
  if (parts.length !== 2) return ''
  const iv = Buffer.from(parts[0], 'hex')
  const encryptedText = Buffer.from(parts[1], 'hex')
  const decipher = crypto.createDecipheriv(ALGORITHM, getKey(), iv)
  let decrypted = decipher.update(encryptedText, undefined, 'utf8')
  decrypted += decipher.final('utf8')
  return decrypted
}

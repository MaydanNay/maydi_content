'use server'

import { prisma } from '@/lib/prisma'
import bcrypt from 'bcryptjs'
import { createSession, deleteSession, getSession } from '@/lib/auth'
import { redirect } from 'next/navigation'

// Не больше 10 неудачных попыток на логин за 15 минут (в памяти одного процесса)
const failures = new Map<string, { count: number; since: number }>()
const WINDOW_MS = 15 * 60 * 1000
const MAX_FAILURES = 10

export async function login(formData: FormData) {
  const username = formData.get('username') as string
  const password = formData.get('password') as string

  if (!username || !password) {
    return { error: 'Пожалуйста, заполните все поля' }
  }

  const attempt = failures.get(username)
  const recent = attempt && Date.now() - attempt.since < WINDOW_MS ? attempt : { count: 0, since: Date.now() }
  if (recent.count >= MAX_FAILURES) {
    return { error: 'Слишком много попыток. Повторите через 15 минут' }
  }

  failures.set(username, { count: recent.count + 1, since: recent.since })

  const user = await prisma.user.findUnique({
    where: { username }
  })

  if (!user) {
    return { error: 'Неверный логин или пароль' }
  }

  const passwordMatch = await bcrypt.compare(password, user.password)

  if (!passwordMatch) {
    return { error: 'Неверный логин или пароль' }
  }

  failures.delete(username)
  await createSession(user.id, user.role)
  redirect('/')
}

export async function logout() {
  await deleteSession()
  redirect('/login')
}

export async function getCurrentUser() {
  const session = await getSession()
  return session
}

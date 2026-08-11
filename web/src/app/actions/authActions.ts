'use server'

import { prisma } from '@/lib/prisma'
import bcrypt from 'bcryptjs'
import { createSession, deleteSession, getSession } from '@/lib/auth'
import { redirect } from 'next/navigation'

export async function login(formData: FormData) {
  const username = formData.get('username') as string
  const password = formData.get('password') as string

  if (!username || !password) {
    return { error: 'Пожалуйста, заполните все поля' }
  }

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

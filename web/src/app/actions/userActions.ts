'use server'

import { prisma } from '@/lib/prisma'
import bcrypt from 'bcryptjs'
import { getSession } from '@/lib/auth'
import { revalidatePath } from 'next/cache'

export async function getUsers() {
  const session = await getSession()
  if (!session || session.role !== 'ADMIN') {
    throw new Error('Unauthorized')
  }

  const users = await prisma.user.findMany({
    select: {
      id: true,
      username: true,
      role: true,
      createdAt: true
    },
    orderBy: {
      createdAt: 'desc'
    }
  })

  return users
}

export async function createUser(formData: FormData) {
  const session = await getSession()
  if (!session || session.role !== 'ADMIN') {
    return { error: 'У вас нет прав для выполнения этого действия' }
  }

  const username = formData.get('username') as string
  const password = formData.get('password') as string
  const role = formData.get('role') as string || 'PARTICIPANT'

  if (!username || !password) {
    return { error: 'Пожалуйста, заполните логин и пароль' }
  }

  try {
    const existingUser = await prisma.user.findUnique({
      where: { username }
    })

    if (existingUser) {
      return { error: 'Пользователь с таким логином уже существует' }
    }

    const hashedPassword = await bcrypt.hash(password, 10)

    await prisma.user.create({
      data: {
        username,
        password: hashedPassword,
        role
      }
    })

    revalidatePath('/admin')
    return { success: true }
  } catch (error) {
    console.error('Error creating user:', error)
    return { error: 'Ошибка при создании пользователя' }
  }
}

import React from 'react'
import { getCurrentUser } from '../actions/authActions'
import { prisma } from '@/lib/prisma'
import Link from 'next/link'
import { ChevronLeft, User } from 'lucide-react'
import { ProfileClient } from './ProfileClient'
import { redirect } from 'next/navigation'

export default async function ProfilePage() {
  const session = await getCurrentUser()
  if (!session) {
    redirect('/login')
  }

  const user = await prisma.user.findUnique({
    where: { id: session.userId }
  })

  return (
    <div className="min-h-screen bg-black text-white p-6 font-sans">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center gap-4 mb-8">
          <Link href="/" className="p-2 bg-zinc-900 border border-zinc-800 rounded hover:bg-zinc-800 transition-colors">
            <ChevronLeft size={20} />
          </Link>
          <h1 className="text-2xl font-bold">Профиль</h1>
        </div>

        <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-6 mb-6">
          <div className="flex items-center gap-4 mb-6">
            <div className="w-16 h-16 bg-zinc-900 rounded-full flex items-center justify-center border border-zinc-800">
              <User size={32} className="text-zinc-500" />
            </div>
            <div>
              <h2 className="text-xl font-bold">{user?.username || 'Пользователь'}</h2>
              <p className="text-zinc-500 text-sm">Роль: {user?.role === 'ADMIN' ? 'Администратор' : 'Участник'}</p>
            </div>
          </div>
          
          <ProfileClient isAdmin={user?.role === 'ADMIN'} />
        </div>
      </div>
    </div>
  )
}

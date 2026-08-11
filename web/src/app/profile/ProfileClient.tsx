'use client'

import React, { useState } from 'react'
import { LogOut, Share2, Shield, Calendar } from 'lucide-react'
import { logout } from '../actions/authActions'
import { ChannelsModal } from '@/components/ChannelsModal'
import Link from 'next/link'

interface ProfileClientProps {
  isAdmin: boolean;
}

export function ProfileClient({ isAdmin }: ProfileClientProps) {
  const [isChannelsModalOpen, setIsChannelsModalOpen] = useState(false)

  return (
    <>
      <div className="space-y-3">
        <button
          onClick={() => setIsChannelsModalOpen(true)}
          className="w-full flex items-center justify-between p-4 bg-zinc-900 border border-zinc-800 rounded-lg hover:bg-zinc-800 transition-colors"
        >
          <div className="flex items-center gap-3">
            <Share2 size={18} className="text-indigo-400" />
            <span className="font-medium">Подключить соцсети</span>
          </div>
        </button>

        <a
          href="/api/oauth/google/init?service=calendar"
          className="w-full flex items-center justify-between p-4 bg-zinc-900 border border-zinc-800 rounded-lg hover:bg-zinc-800 transition-colors"
        >
          <div className="flex items-center gap-3">
            <Calendar size={18} className="text-blue-400" />
            <span className="font-medium">Синхронизировать с Google Календарем</span>
          </div>
        </a>

        {isAdmin && (
          <Link
            href="/admin"
            className="w-full flex items-center justify-between p-4 bg-zinc-900 border border-zinc-800 rounded-lg hover:bg-zinc-800 transition-colors"
          >
            <div className="flex items-center gap-3">
              <Shield size={18} className="text-amber-400" />
              <span className="font-medium">Панель администратора</span>
            </div>
          </Link>
        )}

        <button
          onClick={() => logout()}
          className="w-full flex items-center justify-between p-4 bg-zinc-900 border border-zinc-800 rounded-lg hover:bg-zinc-800 transition-colors text-rose-500 hover:text-rose-400"
        >
          <div className="flex items-center gap-3">
            <LogOut size={18} />
            <span className="font-medium">Выйти из аккаунта</span>
          </div>
        </button>
      </div>

      {isChannelsModalOpen && (
        <ChannelsModal onClose={() => setIsChannelsModalOpen(false)} />
      )}
    </>
  )
}

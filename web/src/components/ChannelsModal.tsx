'use client'

import React, { useState, useEffect } from 'react'
import { X, Plus, Trash2, Edit2, Briefcase, Send, AtSign, Hash, Newspaper, Terminal, Box } from 'lucide-react'
import { getChannels, createChannel, updateChannel, deleteChannel, connectTelegram } from '../app/actions/channelActions'
import { getCurrentUser } from '../app/actions/authActions'
import { DialogModal, DialogState } from './DialogModal'
import { Dropdown } from './Dropdown'
import { getUsers } from '../app/actions/userActions'

interface Channel {
  socialConnectionId?: string | null
  id: string
  name: string
  platform: string
  userId: string
  n8nTargetId: string
  user?: { username: string }
  botToken?: string
  chatId?: string
}

interface ChannelsModalProps {
  onClose: () => void
}

const PLATFORMS = [
  'LINKEDIN',
  'GMAIL',
  'YOUTUBE',
  'TELEGRAM',
  'THREADS',
  'X',
  'MEDIUM',
  'DEVTO',
  'HASHNODE',
  'CUSTOM',
  'OTHER'
]

// Вход в аккаунт для уже созданных каналов
const RECONNECT: Record<string, string> = {
  LINKEDIN: '/api/oauth/linkedin/init',
  X: '/api/oauth/x/init',
  THREADS: '/api/oauth/threads/init',
  GMAIL: '/api/oauth/google/init?service=gmail',
  YOUTUBE: '/api/oauth/google/init?service=youtube'
}

export function ChannelsModal({ onClose }: ChannelsModalProps) {
  const [channels, setChannels] = useState<Channel[]>([])
  const [loading, setLoading] = useState(true)
  const [isEditing, setIsEditing] = useState(false)
  const [currentChannel, setCurrentChannel] = useState<Partial<Channel>>({
    name: '',
    platform: 'LINKEDIN',
    n8nTargetId: ''
  })
  const [isSaving, setIsSaving] = useState(false)

  const [dialog, setDialog] = useState<DialogState>({ isOpen: false, type: 'alert', message: '' })
  const [currentUser, setCurrentUser] = useState<any>(null)
  const [allUsers, setAllUsers] = useState<{ id: string, username: string }[]>([])

  useEffect(() => {
    getCurrentUser().then(user => {
      setCurrentUser(user)
      if (user?.role === 'ADMIN') {
        getUsers().then(setAllUsers).catch(() => { })
      }
    })
  }, [])

  const fetchChannels = async () => {
    setLoading(true)
    const data = await getChannels()
    setChannels(data)
    setLoading(false)
  }

  useEffect(() => {
    fetchChannels()
  }, [])

  const renderIcon = (platform: string) => {
    switch (platform) {
      case 'TELEGRAM': return <Send size={14} className="text-blue-400" />
      case 'THREADS': return <AtSign size={14} className="text-zinc-200" />
      case 'X': return <Hash size={14} className="text-zinc-200" />
      case 'MEDIUM': return <Newspaper size={14} className="text-zinc-200" />
      case 'DEVTO': return <Terminal size={14} className="text-zinc-200" />
      case 'HASHNODE': return <Box size={14} className="text-blue-500" />
      default: return <Briefcase size={14} className="text-blue-600" />
    }
  }

  const handleSave = async () => {
    const isCustom = ['CUSTOM', 'OTHER'].includes(currentChannel.platform || '')
    if (!currentChannel.name || (isCustom && !currentChannel.n8nTargetId)) return
    setIsSaving(true)

    let res;
    // Если это создание нового Telegram-канала
    if (currentChannel.platform === 'TELEGRAM' && !currentChannel.id) {
      if (!currentChannel.botToken || !currentChannel.chatId) {
        setDialog({ isOpen: true, type: 'alert', message: 'Пожалуйста, заполните Bot Token и Chat ID' })
        setIsSaving(false)
        return
      }
      res = await connectTelegram({
        name: currentChannel.name,
        n8nTargetId: currentChannel.n8nTargetId || '',
        botToken: currentChannel.botToken,
        chatId: currentChannel.chatId
      })
    } else if (currentChannel.id) {
      res = await updateChannel(currentChannel.id, currentChannel as any)
    } else {
      res = await createChannel(currentChannel as any)

      // Если это LinkedIn и мы только что создали канал - редирект на OAuth
      if (res && res.success && currentChannel.platform === 'LINKEDIN') {
        window.location.href = '/api/oauth/linkedin/init'
        return
      }
      if (res && res.success && currentChannel.platform === 'X') {
        window.location.href = '/api/oauth/x/init'
        return
      }
      if (res && res.success && currentChannel.platform === 'THREADS') {
        window.location.href = '/api/oauth/threads/init'
        return
      }
    }

    if (res && res.success === false) {
      setDialog({ isOpen: true, type: 'alert', message: 'Ошибка при сохранении: ' + (res.error || 'Убедитесь, что n8n Target ID уникален.') })
      setIsSaving(false)
      return
    }

    await fetchChannels()
    setIsSaving(false)
    setIsEditing(false)
    setCurrentChannel({ name: '', platform: 'LINKEDIN', n8nTargetId: '' })
  }

  const handleDelete = (id: string) => {
    setDialog({
      isOpen: true,
      type: 'confirm',
      message: 'Вы уверены, что хотите удалить этот канал?',
      onConfirm: async () => {
        await deleteChannel(id)
        await fetchChannels()
      }
    })
  }

  const handleEdit = (channel: Channel) => {
    setCurrentChannel(channel)
    setIsEditing(true)
  }

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4 font-sans backdrop-blur-sm">
      <div className="bg-zinc-950 border border-zinc-800 rounded-none w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl">

        {/* Header */}
        <div className="flex justify-between items-center p-6 border-b border-zinc-900">
          <h2 className="text-xl font-bold">Управление аккаунтами</h2>
          <button onClick={onClose} className="text-zinc-400 hover:text-white transition-colors">
            <X size={24} />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {isEditing ? (
            <div className="space-y-4 bg-zinc-900 p-4 border border-zinc-800">
              <h3 className="font-medium text-lg mb-4">{currentChannel.id ? 'Редактировать канал' : 'Новый канал'}</h3>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-zinc-400 mb-1">Название</label>
                  <input
                    type="text"
                    value={currentChannel.name || ''}
                    onChange={e => setCurrentChannel({ ...currentChannel, name: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-800 p-2 text-white focus:outline-none focus:border-zinc-500"
                    placeholder="Например: Мой LinkedIn"
                  />
                </div>
                <div>
                  <label className="block text-sm text-zinc-400 mb-1">Платформа</label>
                  <Dropdown
                    value={currentChannel.platform || 'LINKEDIN'}
                    onChange={val => setCurrentChannel({ ...currentChannel, platform: val })}
                    options={PLATFORMS.map(p => ({ value: p, label: p }))}
                  />
                </div>
                {['CUSTOM', 'OTHER'].includes(currentChannel.platform || 'LINKEDIN') && (
                  <div>
                    <label className="block text-sm text-zinc-400 mb-1">Идентификатор канала (ID)</label>
                    <input
                      type="text"
                      value={currentChannel.n8nTargetId || ''}
                      onChange={e => setCurrentChannel({ ...currentChannel, n8nTargetId: e.target.value })}
                      className="w-full bg-zinc-950 border border-zinc-800 p-2 text-white focus:outline-none focus:border-zinc-500"
                      placeholder="Например: custom_webhook_1"
                    />
                  </div>
                )}
              </div>

              {currentChannel.platform === 'TELEGRAM' && !currentChannel.id && (
                <div className="grid grid-cols-2 gap-4 mt-4 bg-zinc-950/50 p-4 border border-zinc-800/50">
                  <div>
                    <label className="block text-sm text-zinc-400 mb-1">Bot Token</label>
                    <input
                      type="password"
                      value={currentChannel.botToken || ''}
                      onChange={e => setCurrentChannel({ ...currentChannel, botToken: e.target.value })}
                      className="w-full bg-zinc-950 border border-zinc-800 p-2 text-white focus:outline-none focus:border-zinc-500"
                      placeholder="123456:ABC-DEF..."
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-zinc-400 mb-1">Chat ID</label>
                    <input
                      type="text"
                      value={currentChannel.chatId || ''}
                      onChange={e => setCurrentChannel({ ...currentChannel, chatId: e.target.value })}
                      className="w-full bg-zinc-950 border border-zinc-800 p-2 text-white focus:outline-none focus:border-zinc-500"
                      placeholder="-1001234567890"
                    />
                  </div>
                </div>
              )}

              {currentChannel.platform === 'LINKEDIN' && !currentChannel.id && (
                <div className="mt-4 p-3 bg-blue-900/20 text-blue-300 border border-blue-900/50 text-sm">
                  Подключение LinkedIn требует авторизации. После сохранения вы будете перенаправлены на страницу входа LinkedIn.
                </div>
              )}

              {currentChannel.platform === 'X' && !currentChannel.id && (
                <div className="mt-4 p-3 bg-zinc-800/60 text-zinc-300 border border-zinc-700 text-sm">
                  Подключение X требует авторизации. После сохранения вы будете перенаправлены на страницу входа X.
                </div>
              )}

              {currentChannel.platform === 'THREADS' && !currentChannel.id && (
                <div className="mt-4 p-3 bg-zinc-800/60 text-zinc-300 border border-zinc-700 text-sm">
                  Подключение Threads требует авторизации. После сохранения вы будете перенаправлены на страницу входа Threads.
                </div>
              )}

              {currentChannel.platform === 'GMAIL' && !currentChannel.id && (
                <div className="mt-4 p-3 bg-red-900/20 text-red-300 border border-red-900/50 text-sm flex flex-col gap-2">
                  <span>Подключение Gmail требует авторизации через Google. Мы запросим разрешение только на <strong>отправку писем</strong>.</span>
                  <a
                    href="/api/oauth/google/init?service=gmail"
                    className="inline-flex items-center gap-2 px-3 py-1.5 bg-red-700 hover:bg-red-600 text-white text-sm transition-colors w-fit"
                  >
                    Подключить Gmail
                  </a>
                </div>
              )}

              {currentChannel.platform === 'YOUTUBE' && !currentChannel.id && (
                <div className="mt-4 p-3 bg-rose-900/20 text-rose-300 border border-rose-900/50 text-sm flex flex-col gap-2">
                  <span>Подключение YouTube требует авторизации через Google. Мы запросим разрешение только на <strong>загрузку видео</strong>.</span>
                  <a
                    href="/api/oauth/google/init?service=youtube"
                    className="inline-flex items-center gap-2 px-3 py-1.5 bg-rose-700 hover:bg-rose-600 text-white text-sm transition-colors w-fit"
                  >
                    Подключить YouTube
                  </a>
                </div>
              )}
              
              {currentChannel.id && RECONNECT[currentChannel.platform || ''] && currentChannel.userId === (currentUser?.id ?? currentUser?.userId) && (
                <div className="mt-4 p-3 bg-zinc-800/60 text-zinc-300 border border-zinc-700 text-sm flex items-center justify-between gap-3">
                  <span>{currentChannel.socialConnectionId ? 'Аккаунт подключён. Если вход истёк, подключите его заново.' : 'Аккаунт не подключён, посты в этот канал не уйдут.'}</span>
                  <a href={RECONNECT[currentChannel.platform || '']} className="shrink-0 px-3 py-1.5 bg-zinc-700 hover:bg-zinc-600 text-white transition-colors">
                    {currentChannel.socialConnectionId ? 'Подключить заново' : 'Подключить'}
                  </a>
                </div>
              )}

              {currentUser?.role === 'ADMIN' && (
                <div>
                  <label className="block text-sm text-zinc-400 mb-1">Владелец (Только для Админа)</label>
                  <Dropdown
                    value={currentChannel.userId || ''}
                    onChange={val => setCurrentChannel({...currentChannel, userId: val})}
                    options={allUsers.map(u => ({ value: u.id, label: u.username }))}
                    placeholder="-- Выберите пользователя --"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 mt-4 pt-4 border-t border-zinc-800">
                <button
                  onClick={() => setIsEditing(false)}
                  className="px-4 py-2 bg-zinc-800 text-white hover:bg-zinc-700 transition-colors"
                >
                  Отмена
                </button>
                <button
                  onClick={handleSave}
                  disabled={isSaving || !currentChannel.name || (['CUSTOM', 'OTHER'].includes(currentChannel.platform || '') && !currentChannel.n8nTargetId)}
                  className="px-4 py-2 bg-white text-black font-medium hover:bg-zinc-200 transition-colors disabled:opacity-50"
                >
                  {isSaving ? 'Сохранение...' : 'Сохранить'}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
                <p className="text-zinc-400 text-sm">Управляйте вашими социальными сетями.</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => {
                      setCurrentChannel({ name: '', platform: 'LINKEDIN', n8nTargetId: '' })
                      setIsEditing(true)
                    }}
                    className="flex items-center gap-2 px-3 py-1.5 bg-zinc-800 text-white text-sm hover:bg-zinc-700 transition-colors"
                  >
                    <Plus size={16} /> Добавить канал
                  </button>
                </div>
              </div>

              {loading ? (
                <div className="py-10 text-center text-zinc-500">Загрузка...</div>
              ) : channels.length === 0 ? (
                <div className="py-10 text-center text-zinc-500 border border-dashed border-zinc-800">
                  Нет добавленных каналов.
                </div>
              ) : (
                <div className="space-y-2">
                  {channels.map(channel => (
                    <div key={channel.id} className="flex items-center justify-between p-3 bg-zinc-900 border border-zinc-800">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-zinc-950 border border-zinc-800">
                          {renderIcon(channel.platform)}
                        </div>
                        <div>
                          <div className="font-medium text-white">
                            {channel.name}
                            {currentUser?.role === 'ADMIN' && channel.user && (
                              <span className="ml-2 text-xs text-indigo-400 font-normal px-2 py-0.5 bg-indigo-500/10 rounded">
                                {channel.user.username}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-zinc-500 flex gap-2">
                            {['CUSTOM', 'OTHER'].includes(channel.platform) && (
                              <>
                                <span>ID: {channel.n8nTargetId}</span>
                                <span>•</span>
                              </>
                            )}
                            <span>{channel.platform}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleEdit(channel)}
                          className="p-2 text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
                          title="Редактировать"
                        >
                          <Edit2 size={16} />
                        </button>
                        <button
                          onClick={() => handleDelete(channel.id)}
                          className="p-2 text-rose-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                          title="Удалить"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
      <DialogModal dialog={dialog} onClose={() => setDialog(prev => ({ ...prev, isOpen: false }))} />
    </div>
  )
}

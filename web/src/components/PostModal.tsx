'use client'

import React, { useState } from 'react'
import { generatePost, upsertPost, deletePost, uploadMedia, getChannels } from '@/app/actions/postActions'
import { DialogModal, DialogState } from './DialogModal'
import { checkPost, textLength, TEXT_LIMITS } from '@/lib/limits'
import { X, Sparkles, Send, Save, Trash, Clock, AlignLeft, Send as TelegramIcon, MessageCircle, Paperclip, Loader2 } from 'lucide-react'

// datetime-local ждёт местное время; toISOString() дал бы UTC и сдвигал пост при каждом сохранении
function toLocalInput(value: string | Date): string {
  const d = new Date(value)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

const CHANNEL_STATUS: Record<string, [string, string]> = {
  PENDING: ['не отправлялся', 'text-zinc-500'],
  SENDING: ['отправляется', 'text-sky-300'],
  PUBLISHED: ['опубликован', 'text-emerald-300'],
  ERROR: ['ошибка', 'text-rose-300']
}

export function PostModal({ post, date, onClose }: { post?: any, date?: Date, onClose: () => void }) {
  const [tab, setTab] = useState<'manual' | 'ai'>('manual')
  const [title, setTitle] = useState(post?.title || '')
  const [content, setContent] = useState(post?.content || '')
  const [status, setStatus] = useState(post?.status || 'DRAFT')
  const [selectedChannelIds, setSelectedChannelIds] = useState<string[]>(
    post?.channels ? post.channels.map((pc: any) => pc.channelId) : []
  )
  const [channels, setChannels] = useState<any[]>([])
  const [isLoadingChannels, setIsLoadingChannels] = useState(true)
  const [dialog, setDialog] = useState<DialogState>({ isOpen: false, type: 'alert', message: '' })

  React.useEffect(() => {
    getChannels()
      .then(data => {
        setChannels(data)
        if (!post && data.length > 0) {
          // Если это новый пост, выбираем первый канал по умолчанию
          setSelectedChannelIds([data[0].id])
        }
      })
      .finally(() => setIsLoadingChannels(false))
  }, [post])
  
  const [scheduledAt, setScheduledAt] = useState<string>(
    post?.scheduledAt 
      ? toLocalInput(post.scheduledAt)
      : (date ? toLocalInput(date) : '')
  )
  
  const [attachments, setAttachments] = useState<{url: string, type: string}[]>(post?.attachments || [])
  const [isUploading, setIsUploading] = useState(false)
  // Derived state
  const selectedChannelsData = channels.filter(c => selectedChannelIds.includes(c.id));
  const platform = selectedChannelsData.length > 0 ? selectedChannelsData[0].platform : 'LINKEDIN';

  // Каналы, куда пост уже вышел, при повторе после ошибки не отправляются и не проверяются
  const alreadySent: string[] = post && post.status !== 'PUBLISHED'
    ? post.channels.filter((pc: any) => pc.status === 'PUBLISHED').map((pc: any) => pc.channelId)
    : []
  const toSend = selectedChannelsData.filter(c => !alreadySent.includes(c.id))
  const problems = isLoadingChannels || (selectedChannelsData.length > 0 && toSend.length === 0)
    ? []
    : checkPost({ content, attachments }, toSend)
  const [showChannelDropdown, setShowChannelDropdown] = useState(false);

  // AI State
  const [aiPrompt, setAiPrompt] = useState(post?.aiPrompt || '')
  const [format, setFormat] = useState('LinkedIn B2B (EN)')
  const [aiModel, setAiModel] = useState('gpt-5.4')
  const [isGenerating, setIsGenerating] = useState(false)
  
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return

    // Pre-validate media types
    let hasImage = attachments.some(a => a.type === 'IMAGE')
    let hasVideo = attachments.some(a => a.type === 'VIDEO')
    let hasFile = attachments.some(a => a.type === 'FILE')
    let videoCount = attachments.filter(a => a.type === 'VIDEO').length

    for (let i = 0; i < files.length; i++) {
      const type = files[i].type
      if (type.startsWith('image/')) hasImage = true
      else if (type.startsWith('video/')) {
        hasVideo = true
        videoCount++
      }
      else hasFile = true
    }

    if ((hasImage ? 1 : 0) + (hasVideo ? 1 : 0) + (hasFile ? 1 : 0) > 1) {
      setDialog({ isOpen: true, type: 'alert', message: 'Нельзя смешивать разные форматы медиа. Выберите либо только фото, либо только документы, либо одно видео.' })
      e.target.value = ''
      return
    }

    if (hasVideo && videoCount > 1) {
      setDialog({ isOpen: true, type: 'alert', message: 'Можно прикрепить только одно видео.' })
      e.target.value = ''
      return
    }
    
    setIsUploading(true)
    try {
      const newAttachments = [...attachments]
      for (let i = 0; i < files.length; i++) {
        const formData = new FormData()
        formData.append('file', files[i])
        const result = await uploadMedia(formData)
        newAttachments.push({ url: result.mediaPath, type: result.mediaType })
      }
      setAttachments(newAttachments)
    } catch (error: any) {
      setDialog({ isOpen: true, type: 'alert', message: 'Ошибка загрузки файла: ' + error.message })
    } finally {
      setIsUploading(false)
      e.target.value = ''
    }
  }
  
  const handleGenerate = async () => {
    setIsGenerating(true)
    try {
      const { text, error } = await generatePost(aiPrompt, format, aiModel)
      if (error || !text) {
        setDialog({ isOpen: true, type: 'alert', message: 'Ошибка генерации: ' + (error || 'пустой ответ') })
        return
      }
      setContent(text)
      setTab('manual')
    } catch (e: any) {
      setDialog({ isOpen: true, type: 'alert', message: 'Ошибка генерации: ' + e.message })
    } finally {
      setIsGenerating(false)
    }
  }

  const handleSave = async (newStatus: string, overrideDate?: Date) => {
    try {
      const { error } = await upsertPost({
        id: post?.id,
        title,
        content,
        status: newStatus,
        channelIds: selectedChannelIds,
        source: post?.source || (tab === 'ai' || aiPrompt ? 'AI' : 'MANUAL'),
        aiPrompt,
        scheduledAt: overrideDate ? overrideDate : (scheduledAt ? new Date(scheduledAt) : null),
        attachments
      })
      if (error) {
        setDialog({ isOpen: true, type: 'alert', message: error })
        return
      }
      onClose()
    } catch (e: any) {
      setDialog({ isOpen: true, type: 'alert', message: e.message })
    }
  }

  const handleDelete = () => {
    if (post?.id) {
      setDialog({
        isOpen: true,
        type: 'confirm',
        message: 'Удалить пост?',
        onConfirm: async () => {
          await deletePost(post.id)
          onClose()
        }
      })
    }
  }

  const renderMedia = () => {
    if (attachments.length === 0) return null
    return (
      <div className={`grid gap-2 mb-3 ${attachments.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {attachments.map((att, idx) => (
          <div key={idx} className="relative group">
             {att.type === 'VIDEO' ? (
               <video src={att.url} controls className="w-full rounded-lg max-h-64 object-cover border border-zinc-800" />
             ) : att.type === 'FILE' ? (
               <div className="flex items-center gap-2 p-3 bg-zinc-800/80 rounded-lg border border-zinc-700">
                 <Paperclip className="text-zinc-400 shrink-0" size={24} />
                 <span className="text-sm text-zinc-300 truncate">{att.url.split('/').pop()}</span>
               </div>
             ) : (
               <img src={att.url} alt="Attached media" className="w-full rounded-lg max-h-64 object-cover border border-zinc-800" />
             )}
          </div>
        ))}
      </div>
    )
  }

  const renderPreview = () => {
    if (platform === 'LINKEDIN') {
      return (
        <div className="bg-white rounded-lg p-4 text-zinc-900 text-sm shadow-md flex-1 font-sans">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-10 h-10 rounded-full bg-zinc-300"></div>
            <div>
              <div className="font-bold">maydi Founder</div>
              <div className="text-xs text-zinc-500">Software Engineer • Build in Public</div>
            </div>
          </div>
          {renderMedia()}
          <div className="whitespace-pre-wrap line-clamp-[8] text-sm">
            {content || 'Предпросмотр текста...'}
          </div>
          {content.length > 200 && <div className="text-zinc-500 hover:text-blue-600 cursor-pointer mt-1">...see more</div>}
        </div>
      )
    } else if (platform === 'TELEGRAM') {
      return (
        <div className="bg-[#E4ECEF] rounded-lg p-4 text-black text-sm shadow-md flex-1 font-sans flex flex-col justify-end relative overflow-hidden" style={{ backgroundImage: 'url(https://i.pinimg.com/736x/8c/98/99/8c98994518b575bfd8c949e91d20548b.jpg)', backgroundSize: 'cover' }}>
          <div className="absolute inset-0 bg-white/50 backdrop-blur-[2px]"></div>
          <div className="bg-white rounded-2xl rounded-bl-none p-3 max-w-[90%] shadow-sm relative z-10">
            <div className="text-blue-500 font-bold text-xs mb-1">maydi Channel</div>
            {renderMedia()}
            <div className="whitespace-pre-wrap text-[15px] leading-relaxed">
              {content || 'Предпросмотр текста...'}
            </div>
            <div className="text-[10px] text-right text-zinc-400 mt-1">12:00</div>
          </div>
        </div>
      )
    } else if (platform === 'THREADS') {
      return (
        <div className="bg-black border border-zinc-800 rounded-lg p-4 text-white text-sm shadow-md flex-1 font-sans">
          <div className="flex items-start gap-3 mb-2">
            <div className="w-9 h-9 rounded-full bg-zinc-800 shrink-0"></div>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[15px]">maydi_founder</span>
                <span className="text-zinc-500 text-sm">2h</span>
              </div>
              {renderMedia()}
              <div className="whitespace-pre-wrap mt-1 text-[15px]">
                {content || 'Предпросмотр текста...'}
              </div>
            </div>
          </div>
        </div>
      )
    } else if (platform === 'X') {
      return (
        <div className="bg-black border border-zinc-800 rounded-lg p-4 text-white text-sm shadow-md flex-1 font-sans">
          <div className="flex items-start gap-3 mb-2">
            <div className="w-10 h-10 rounded-full bg-zinc-800 shrink-0"></div>
            <div className="flex-1">
              <div className="flex items-center gap-1">
                <span className="font-bold text-[15px]">maydi Founder</span>
                <span className="text-zinc-500 text-[15px]">@maydi_founder · 2h</span>
              </div>
              <div className="whitespace-pre-wrap mt-1 text-[15px] leading-snug">
                {content || 'Предпросмотр текста...'}
              </div>
              {attachments.length > 0 && <div className="mt-3">{renderMedia()}</div>}
            </div>
          </div>
        </div>
      )
    } else if (platform === 'MEDIUM' || platform === 'DEVTO' || platform === 'HASHNODE') {
      return (
        <div className="bg-white border border-zinc-200 rounded-lg p-6 text-zinc-900 shadow-md flex-1 font-serif overflow-y-auto max-h-[400px]">
          <h1 className="text-2xl font-bold mb-4 leading-tight font-sans">
            {title || 'Заголовок статьи будет здесь'}
          </h1>
          <div className="flex items-center gap-2 mb-6 font-sans">
            <div className="w-8 h-8 rounded-full bg-zinc-200"></div>
            <div>
              <div className="font-medium text-sm">maydi Founder</div>
              <div className="text-xs text-zinc-500">Just now · 5 min read</div>
            </div>
          </div>
          {renderMedia()}
          <div className="whitespace-pre-wrap text-lg leading-relaxed text-zinc-800">
            {content || 'Здесь будет сгенерированная статья (лонгрид)...'}
          </div>
        </div>
      )
    }
  }

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-zinc-900 border border-zinc-700 rounded-xl w-full max-w-5xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className="flex justify-between items-center p-4 border-b border-zinc-800 bg-zinc-950">
          <div className="flex items-center space-x-6">
            <div className="flex space-x-2">
              <button 
                className={`px-4 py-2 rounded-md font-medium transition-colors ${tab === 'manual' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'}`}
                onClick={() => setTab('manual')}
              >
                ✍️ Ручной ввод
              </button>
              <button 
                className={`px-4 py-2 rounded-md font-medium transition-colors flex items-center gap-2 ${tab === 'ai' ? 'bg-indigo-900/50 text-indigo-300' : 'text-zinc-400 hover:text-white'}`}
                onClick={() => setTab('ai')}
              >
                <Sparkles size={16} /> AI Co-Pilot
              </button>
            </div>
          </div>
          <button onClick={onClose} className="text-zinc-400 hover:text-white"><X /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 flex flex-col lg:flex-row gap-6">
          
          {/* Main Content Area */}
          <div className="flex-1 space-y-4">
            {tab === 'manual' ? (
              <>
                <div className="flex gap-4">
                  <div className="flex-1">
                    <label className="block text-sm font-medium text-zinc-400 mb-1">Название (для себя)</label>
                    <input 
                      type="text" 
                      value={title} 
                      onChange={e => setTitle(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded p-2 text-white focus:outline-none focus:border-zinc-600"
                      placeholder="Тема поста..."
                    />
                  </div>
                  <div className="w-64">
                    <label className="block text-sm font-medium text-zinc-400 mb-1">Дата публикации</label>
                    <input 
                      type="datetime-local"
                      value={scheduledAt}
                      onChange={e => setScheduledAt(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded p-2 text-white focus:outline-none focus:border-zinc-600 [color-scheme:dark]"
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="block text-sm font-medium text-zinc-400">Текст поста</label>
                    <span className="text-xs text-zinc-500 flex gap-3">
                      {(selectedChannelsData.length ? Array.from(new Set(selectedChannelsData.map(c => c.platform as string))) : [platform]).map(p => {
                        const length = textLength(p, content)
                        const limit = TEXT_LIMITS[p]
                        return (
                          <span key={p} className={limit && length > limit ? 'text-rose-500' : ''}>
                            {p}: {length}{limit ? ` / ${limit}` : ''}
                          </span>
                        )
                      })}
                    </span>
                  </div>
                    <textarea 
                      value={content}
                      onChange={e => setContent(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded p-3 text-zinc-300 font-mono text-sm focus:outline-none focus:border-zinc-600"
                      rows={15}
                      placeholder={`Write here for ${platform}...`}
                    />
                  </div>
                  
                  {/* Media Upload Area */}
                  <div className="pb-8">
                      <label className="block text-sm font-medium text-zinc-400 mb-2">Медиа (Фото / Видео)</label>
                      <div className="flex flex-col gap-3">
                        <label className="cursor-pointer bg-zinc-800 hover:bg-zinc-700 text-white px-4 py-2 rounded text-sm font-medium transition-colors flex items-center justify-center gap-2 w-max">
                          {isUploading ? <Loader2 size={16} className="animate-spin" /> : <Paperclip size={16} />}
                          {isUploading ? 'Загрузка...' : 'Прикрепить файл'}
                          <input type="file" multiple accept="image/*,video/*,application/pdf,.doc,.docx" className="hidden" onChange={handleFileUpload} disabled={isUploading} />
                        </label>
                        <div className="flex flex-col gap-2 w-full mt-1">
                          {attachments.map((att, idx) => (
                            <div key={idx} className="flex items-center gap-2 text-sm text-zinc-400 bg-zinc-900 border border-zinc-800 p-2 rounded">
                              <Paperclip size={14} className="shrink-0" />
                              <span className="truncate flex-1">{att.url.split('/').pop()}</span>
                              <span className="text-xs bg-zinc-800 px-1.5 py-0.5 rounded uppercase font-mono">{att.type}</span>
                              <button onClick={() => setAttachments(attachments.filter((_, i) => i !== idx))} className="text-rose-500 hover:text-rose-400 ml-1"><X size={16}/></button>
                            </div>
                          ))}
                        </div>
                      </div>
                  </div>
                </>
              ) : (
              <>
                <div>
                  <label className="block text-sm font-medium text-zinc-400 mb-1">Формат поста</label>
                  <select 
                    value={format} 
                    onChange={e => setFormat(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded p-2 text-white focus:outline-none focus:border-zinc-600"
                  >
                    <option>LinkedIn B2B (EN)</option>
                    <option>Telegram Casual (RU)</option>
                    <option>Short X Thread (EN)</option>
                    <option>Build in Public (Кейс студии)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-zinc-400 mb-1">Нейросеть (Мозг)</label>
                  <select 
                    value={aiModel} 
                    onChange={e => setAiModel(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded p-2 text-white focus:outline-none focus:border-zinc-600"
                  >
                    <option value="gemini">Google Gemini 1.5 Pro</option>
                    <option value="gpt-5.4">OpenAI GPT-5.4</option>
                    <option value="gpt-5.4-mini">OpenAI GPT-5.4 Mini</option>
                    <option value="gpt-5.4-nano">OpenAI GPT-5.4 Nano</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-zinc-400 mb-1">Тезисы / Мысли</label>
                  <textarea 
                    value={aiPrompt}
                    onChange={e => setAiPrompt(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded p-3 text-zinc-300 text-sm focus:outline-none focus:border-zinc-600"
                    rows={8}
                    placeholder="О чем должен быть пост?"
                  />
                </div>
                <button 
                  onClick={handleGenerate}
                  disabled={isGenerating || !aiPrompt}
                  className="w-full py-3 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-medium flex justify-center items-center gap-2 disabled:opacity-50"
                >
                  {isGenerating ? 'Генерация...' : <><Sparkles size={18} /> Сгенерировать для {platform}</>}
                </button>
              </>
            )}
          </div>

          {/* Sidebar / Preview */}
          <div className="w-full lg:w-[450px] flex flex-col space-y-6">
            
            {/* Channels Selection */}
            <div className="bg-zinc-950 border border-zinc-800 rounded p-4">
              <label className="block text-sm font-medium text-zinc-400 mb-2">Каналы публикации</label>
              <div className="relative">
                <button 
                  onClick={() => setShowChannelDropdown(!showChannelDropdown)}
                  className="bg-zinc-900 border border-zinc-700 text-white text-sm rounded p-2 focus:outline-none focus:border-zinc-500 w-full text-left flex justify-between items-center transition-colors hover:bg-zinc-800"
                >
                  <span className="truncate">
                    {selectedChannelIds.length === 0 ? 'Выберите...' : `${selectedChannelIds.length} выбрано`}
                  </span>
                  <span className="text-xs ml-2 opacity-50">▼</span>
                </button>
                
                {showChannelDropdown && (
                  <div className="absolute top-full left-0 mt-2 w-full bg-zinc-800 border border-zinc-700 rounded-md shadow-2xl z-50 p-2 max-h-[300px] overflow-y-auto">
                    {channels.map(c => (
                      <label key={c.id} className="flex items-center gap-3 p-2.5 hover:bg-zinc-700 rounded cursor-pointer transition-colors">
                        <input 
                          type="checkbox" 
                          className="rounded border-zinc-600 text-indigo-500 focus:ring-indigo-500 bg-zinc-900 shrink-0 w-4 h-4"
                          checked={selectedChannelIds.includes(c.id)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedChannelIds([...selectedChannelIds, c.id]);
                            } else {
                              setSelectedChannelIds(selectedChannelIds.filter(id => id !== c.id));
                            }
                          }}
                        />
                        <div className="flex flex-col overflow-hidden">
                          <span className="text-sm text-zinc-200 truncate font-medium">{c.name}</span>
                          <span className="text-[10px] text-zinc-400 uppercase tracking-wider">{c.platform}</span>
                        </div>
                      </label>
                    ))}
                    {isLoadingChannels && <div className="p-3 text-sm text-zinc-400 text-center">Загрузка...</div>}
                    {!isLoadingChannels && channels.length === 0 && <div className="p-3 text-sm text-zinc-400 text-center">Нет добавленных каналов</div>}
                  </div>
                )}
              </div>
            </div>

            {/* Preview Box */}
            <div className="flex flex-col h-full min-h-[300px]">
              <h3 className="text-zinc-400 font-medium text-sm mb-2">Предпросмотр ({platform})</h3>
              {renderPreview()}
            </div>
            
          </div>
        </div>

        {post?.channels?.some((pc: any) => pc.status !== 'PENDING') && (
          <ul aria-label="Статус по каналам" className="px-4 py-2 border-t border-zinc-800 text-sm space-y-1 max-h-32 overflow-y-auto">
            {post.channels.map((pc: any) => {
              const [label, color] = CHANNEL_STATUS[pc.status] || CHANNEL_STATUS.PENDING
              return (
                <li key={pc.channelId} className="flex gap-2">
                  <span className="text-zinc-300 shrink-0">{pc.channel.name}</span>
                  <span className={color}>{label}{pc.errorMessage ? `: ${pc.errorMessage}` : ''}</span>
                </li>
              )
            })}
          </ul>
        )}

        {post?.status === 'ERROR' && (
          <div className="px-4 py-2 border-t border-rose-500/30 bg-rose-950/40 text-rose-300 text-sm">
            {post.channels?.some((pc: any) => pc.status === 'PUBLISHED')
              ? 'Повторная отправка пойдёт только в каналы, где пост не вышел.'
              : post.channels?.some((pc: any) => pc.status === 'ERROR')
                ? 'Пост не вышел ни в одном канале. Повторная отправка пойдёт во все.'
                : `${post.errorMessage || 'Ошибка публикации'}. Повторная отправка пойдёт во все выбранные каналы.`}
          </div>
        )}

        {problems.length > 0 && (
          <div role="status" aria-label="Что мешает запланировать" className="px-4 py-2 border-t border-amber-500/30 bg-amber-950/40 text-amber-300 text-sm max-h-28 overflow-y-auto">
            <div className="font-medium">Запланировать пока нельзя, черновик сохранить можно:</div>
            <ul>{problems.map(problem => <li key={problem}>{problem}</li>)}</ul>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex justify-between p-4 border-t border-zinc-800 bg-zinc-950">
          <div>
            {post?.id && (
              <button onClick={handleDelete} title="Удалить" className="text-rose-500 hover:bg-rose-500/10 p-2 rounded flex items-center transition-colors">
                <Trash size={20} />
              </button>
            )}
          </div>
          <div className="flex gap-3">
            <button 
              onClick={() => handleSave('DRAFT')}
              title="Сохранить (Draft)"
              className="p-2 rounded border border-zinc-700 text-zinc-300 hover:bg-zinc-800 transition-colors flex items-center"
            >
              <Save size={20} />
            </button>
            <button 
              disabled={isLoadingChannels || problems.length > 0} 
              onClick={() => {
                const now = new Date()
                setScheduledAt(toLocalInput(now))
                handleSave('SCHEDULED', now)
              }}
              className="px-4 py-2 rounded bg-indigo-600 text-white hover:bg-indigo-500 font-medium transition-colors flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Sparkles size={16} /> Сейчас
            </button>
            <button 
              disabled={isLoadingChannels || problems.length > 0} 
              onClick={() => handleSave('SCHEDULED')}
              className="px-4 py-2 rounded bg-white text-black hover:bg-zinc-200 font-medium transition-colors flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Send size={16} /> Запланировать
            </button>
          </div>
        </div>

      </div>
      <DialogModal dialog={dialog} onClose={() => setDialog(prev => ({ ...prev, isOpen: false }))} />
    </div>
  )
}

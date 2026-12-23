import React from 'react'
import { Briefcase, Send, AtSign, Hash, Newspaper, Terminal, Box, Image as ImageIcon, Video, Paperclip } from 'lucide-react'

interface PostCardProps {
  post: {
    id: string
    title: string | null
    content: string
    status: string
    attachments?: { url: string, type: string }[]
    channels?: any[]
  }
  onClick: (id: string) => void
  viewMode?: 'month' | 'week' | 'day'
}

export function PostCard({ post, onClick, viewMode = 'month' }: PostCardProps) {
  let bgClass = 'bg-zinc-800/80 border-zinc-700 text-zinc-300'
  
  if (post.status === 'SCHEDULED') {
    bgClass = 'bg-amber-950/40 border-amber-500/50 text-amber-300'
  } else if (post.status === 'PUBLISHING') {
    bgClass = 'bg-sky-950/40 border-sky-500/50 text-sky-300'
  } else if (post.status === 'PUBLISHED') {
    bgClass = 'bg-emerald-950/40 border-emerald-500/50 text-emerald-300'
  } else if (post.status === 'ERROR') {
    bgClass = 'bg-rose-950/40 border-rose-500/50 text-rose-300'
  }

  const renderIcon = () => {
    const firstPlatform = post.channels && post.channels.length > 0 
      ? post.channels[0].channel.platform 
      : 'LINKEDIN'
      
    switch (firstPlatform) {
      case 'TELEGRAM': return <Send size={10} className="text-blue-400 shrink-0" />
      case 'THREADS': return <AtSign size={10} className="text-zinc-200 shrink-0" />
      case 'X': return <Hash size={10} className="text-zinc-200 shrink-0" />
      case 'MEDIUM': return <Newspaper size={10} className="text-zinc-200 shrink-0" />
      case 'DEVTO': return <Terminal size={10} className="text-zinc-200 shrink-0" />
      case 'HASHNODE': return <Box size={10} className="text-blue-500 shrink-0" />
      default: return <Briefcase size={10} className="text-blue-600 shrink-0" />
    }
  }

  return (
    <div 
      onClick={(e) => {
        e.stopPropagation()
        onClick(post.id)
      }}
      className={`border rounded p-1.5 mb-1 text-xs cursor-pointer ${bgClass} hover:opacity-80 transition-opacity flex flex-row gap-2`}
      title={post.title || post.content.substring(0, 50)}
    >
      <div className="flex-1 flex flex-col gap-1.5 overflow-hidden justify-center">
        <div className="flex items-start gap-1.5 w-full">
          <div className="mt-0.5 shrink-0">{renderIcon()}</div>
          <div className="truncate flex-1">
            {post.title || post.content.substring(0, 40) + '...'}
          </div>
          {viewMode === 'month' && post.attachments && post.attachments.length > 0 && (
            <div className="flex items-center gap-1 mt-0.5 opacity-70 shrink-0" title="Вложение">
              {post.attachments[0].type === 'VIDEO' ? <Video size={12} /> : post.attachments[0].type === 'FILE' ? <Paperclip size={12} /> : <ImageIcon size={12} />}
              {post.attachments.length > 1 && <span className="text-[9px] bg-white/20 px-1 rounded-sm">+{post.attachments.length - 1}</span>}
            </div>
          )}
        </div>
      </div>
      
      {viewMode !== 'month' && post.attachments && post.attachments.length > 0 && (
        <div className="w-24 shrink-0 relative">
          {post.attachments[0].type === 'VIDEO' ? (
             <video src={post.attachments[0].url} className="w-full h-12 object-cover rounded border border-white/10" muted />
          ) : post.attachments[0].type === 'FILE' ? (
             <div className="flex items-center justify-center h-12 bg-black/20 rounded border border-white/10 text-[10px]">
               <Paperclip size={14} className="shrink-0" />
             </div>
          ) : (
             <img src={post.attachments[0].url} className="w-full h-12 object-cover rounded border border-white/10" alt="media" />
          )}
          {post.attachments.length > 1 && (
             <div className="absolute bottom-1 right-1 bg-black/70 text-white text-[9px] px-1 rounded backdrop-blur-sm shadow-sm border border-white/10">
               +{post.attachments.length - 1}
             </div>
          )}
        </div>
      )}
    </div>
  )
}

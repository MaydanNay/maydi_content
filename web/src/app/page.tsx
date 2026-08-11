'use client'

import React, { useState, useEffect } from 'react'
import { getPostsByMonth, updatePostDate } from './actions/postActions'
import { PostCard } from '@/components/PostCard'
import { PostModal } from '@/components/PostModal'
import { ChannelsModal } from '@/components/ChannelsModal'
import { ChevronLeft, ChevronRight, Plus, Calendar as CalendarIcon, LayoutGrid, List, User } from 'lucide-react'
import { getCurrentUser } from './actions/authActions'
import Link from 'next/link'

export default function CalendarPage() {
  const [session, setSession] = useState<any>(null)
  const [currentDate, setCurrentDate] = useState(new Date())
  const [viewMode, setViewMode] = useState<'month' | 'week' | 'day'>('month')
  const [posts, setPosts] = useState<any[]>([])

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [selectedPost, setSelectedPost] = useState<any>(null)
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(undefined)

  const loadPosts = async () => {
    // For week/day views near month boundaries, it's safer to load the surrounding months too,
    // but to keep it simple, we'll just load the current year/month of `currentDate`. 
    // A robust app would load a date range, but we stick to the existing API structure.
    const data = await getPostsByMonth(currentDate.getFullYear(), currentDate.getMonth())
    setPosts(data)
  }

  useEffect(() => {
    loadPosts()
  }, [currentDate.getFullYear(), currentDate.getMonth()])

  useEffect(() => {
    const fetchSession = async () => {
      const userSession = await getCurrentUser()
      setSession(userSession)
    }
    fetchSession()
  }, [])

  const nextPeriod = () => {
    const d = new Date(currentDate)
    if (viewMode === 'month') d.setMonth(d.getMonth() + 1)
    if (viewMode === 'week') d.setDate(d.getDate() + 7)
    if (viewMode === 'day') d.setDate(d.getDate() + 1)
    setCurrentDate(d)
  }

  const prevPeriod = () => {
    const d = new Date(currentDate)
    if (viewMode === 'month') d.setMonth(d.getMonth() - 1)
    if (viewMode === 'week') d.setDate(d.getDate() - 7)
    if (viewMode === 'day') d.setDate(d.getDate() - 1)
    setCurrentDate(d)
  }

  const openNewPost = (date?: Date) => {
    setSelectedPost(null)
    setSelectedDate(date || new Date())
    setIsModalOpen(true)
  }

  const openEditPost = (postId: string) => {
    const post = posts.find(p => p.id === postId)
    if (post) {
      setSelectedPost(post)
      setSelectedDate(undefined)
      setIsModalOpen(true)
    }
  }

  const closeAndReload = () => {
    setIsModalOpen(false)
    loadPosts()
  }

  const navigateToDay = (date: Date) => {
    setCurrentDate(date)
    setViewMode('day')
  }

  const handleDrop = async (e: React.DragEvent, targetDate: Date) => {
    e.preventDefault();
    const postId = e.dataTransfer.getData('text/plain');
    if (postId) {
      const post = posts.find(p => p.id === postId);
      if (post) {
        const originalDate = post.scheduledAt ? new Date(post.scheduledAt) : new Date(post.createdAt);
        const newDate = new Date(targetDate);
        newDate.setHours(originalDate.getHours(), originalDate.getMinutes(), 0, 0);
        
        // Optimistic UI update
        setPosts(posts.map(p => p.id === postId ? { ...p, scheduledAt: newDate.toISOString() } : p));
        
        await updatePostDate(postId, newDate);
        loadPosts();
      }
    }
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  }

  // --- Date Math Helpers ---
  const getStartOfWeek = (d: Date) => {
    const date = new Date(d)
    const day = date.getDay()
    const diff = date.getDate() - day + (day === 0 ? -6 : 1) // Adjust so week starts on Monday
    return new Date(date.setDate(diff))
  }

  const formatPeriodLabel = () => {
    if (viewMode === 'month') {
      return currentDate.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })
    }
    if (viewMode === 'day') {
      return currentDate.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
    }
    if (viewMode === 'week') {
      const start = getStartOfWeek(currentDate)
      const end = new Date(start)
      end.setDate(end.getDate() + 6)
      return `${start.getDate()} ${start.toLocaleDateString('ru-RU', { month: 'short' })} - ${end.getDate()} ${end.toLocaleDateString('ru-RU', { month: 'short' })}`
    }
  }

  const renderMonthView = () => {
    const daysInMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0).getDate()
    const firstDayOfMonth = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1).getDay()
    const startingDay = firstDayOfMonth === 0 ? 6 : firstDayOfMonth - 1

    const days = Array.from({ length: daysInMonth }, (_, i) => i + 1)
    const blanks = Array.from({ length: startingDay }, (_, i) => i)

    return (
      <div className="bg-zinc-950 border border-zinc-800 rounded-xl overflow-hidden">
        <div className="grid grid-cols-7 border-b border-zinc-800 bg-zinc-900/50">
          {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(day => (
            <div key={day} className="p-3 text-center text-sm font-medium text-zinc-400">
              {day}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 auto-rows-[120px]">
          {blanks.map(i => (
            <div key={`blank-${i}`} className="border-r border-b border-zinc-800/50 bg-zinc-950/30 p-2"></div>
          ))}
          {days.map(day => {
            const dateObj = new Date(currentDate.getFullYear(), currentDate.getMonth(), day)
            const dayPosts = posts.filter(p => {
              const pDate = p.scheduledAt ? new Date(p.scheduledAt) : new Date(p.createdAt)
              return pDate.getDate() === day && pDate.getMonth() === currentDate.getMonth() && pDate.getFullYear() === currentDate.getFullYear()
            })

            const today = new Date()
            const isToday = day === today.getDate() && currentDate.getMonth() === today.getMonth() && currentDate.getFullYear() === today.getFullYear()
            
            return (
              <div
                key={day}
                onClick={() => navigateToDay(dateObj)}
                onDragOver={handleDragOver}
                onDrop={(e) => handleDrop(e, dateObj)}
                className={`border-r border-b border-zinc-800/50 p-2 cursor-pointer transition-all duration-200 relative group hover:scale-[1.02] hover:z-10 hover:shadow-2xl hover:rounded-lg hover:ring-1 hover:ring-zinc-700 ${isToday ? 'bg-zinc-800/50 ring-1 ring-inset ring-zinc-500/50' : 'bg-transparent hover:bg-zinc-900'}`}
              >
                <div className={`text-sm font-medium mb-1 ${isToday ? 'text-white font-bold bg-zinc-700/50 inline-block px-1.5 py-0.5 rounded' : 'text-zinc-500'}`}>{day}</div>
                <div className="space-y-1 overflow-y-auto max-h-[80px] no-scrollbar">
                  {dayPosts.map(post => (
                    <div 
                      key={post.id} 
                      draggable 
                      onDragStart={(e) => { e.dataTransfer.setData('text/plain', post.id); }}
                      onClick={(e) => { e.stopPropagation(); openEditPost(post.id); }}
                    >
                      <PostCard post={post} onClick={openEditPost} viewMode={viewMode} />
                    </div>
                  ))}
                </div>
                <div 
                  className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-white p-1"
                  onClick={(e) => { e.stopPropagation(); openNewPost(dateObj); }}
                >
                  <Plus size={16} />
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  const renderWeekView = () => {
    const startOfWeek = getStartOfWeek(currentDate)
    const weekDays = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(startOfWeek)
      d.setDate(d.getDate() + i)
      return d
    })

    return (
      <div className="bg-zinc-950 border border-zinc-800 rounded-xl overflow-hidden flex divide-x divide-zinc-800">
        {weekDays.map((dateObj, idx) => {
          const dayName = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'][dateObj.getDay()]
          const isToday = dateObj.toDateString() === new Date().toDateString()
          
          const dayPosts = posts.filter(p => {
            const pDate = p.scheduledAt ? new Date(p.scheduledAt) : new Date(p.createdAt)
            return pDate.getDate() === dateObj.getDate() && pDate.getMonth() === dateObj.getMonth() && pDate.getFullYear() === dateObj.getFullYear()
          })

          return (
            <div key={idx} className="flex-1 min-h-[600px] flex flex-col hover:bg-zinc-900/50 transition-colors">
              <div 
                className={`p-3 text-center border-b border-zinc-800 ${isToday ? 'bg-indigo-900/20 text-indigo-400' : 'bg-zinc-900/50 text-zinc-400'} cursor-pointer hover:text-white`}
                onClick={() => navigateToDay(dateObj)}
              >
                <div className="text-sm font-medium">{dayName}</div>
                <div className={`text-2xl mt-1 ${isToday ? 'font-bold' : ''}`}>{dateObj.getDate()}</div>
              </div>
              <div 
                className="p-2 flex-1 overflow-y-auto space-y-2 relative group cursor-pointer" 
                onClick={() => navigateToDay(dateObj)}
                onDragOver={handleDragOver}
                onDrop={(e) => handleDrop(e, dateObj)}
              >
                {dayPosts.map(post => (
                  <div 
                    key={post.id} 
                    draggable 
                    onDragStart={(e) => { e.dataTransfer.setData('text/plain', post.id); }}
                    onClick={(e) => { e.stopPropagation(); openEditPost(post.id); }}
                  >
                    <PostCard post={post} onClick={openEditPost} viewMode={viewMode} />
                  </div>
                ))}
                <div 
                  className="absolute bottom-4 right-4 bg-zinc-800 p-2 rounded-full opacity-0 group-hover:opacity-100 hover:bg-zinc-700 transition-all text-white"
                  onClick={(e) => { e.stopPropagation(); openNewPost(dateObj); }}
                >
                  <Plus size={16} />
                </div>
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  const renderDayView = () => {
    const dayPosts = posts.filter(p => {
      const pDate = p.scheduledAt ? new Date(p.scheduledAt) : new Date(p.createdAt)
      return pDate.getDate() === currentDate.getDate() && pDate.getMonth() === currentDate.getMonth() && pDate.getFullYear() === currentDate.getFullYear()
    }).sort((a, b) => {
      const aDate = a.scheduledAt ? new Date(a.scheduledAt) : new Date(a.createdAt)
      const bDate = b.scheduledAt ? new Date(b.scheduledAt) : new Date(b.createdAt)
      return aDate.getTime() - bDate.getTime()
    })

    return (
      <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-6 min-h-[500px]">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl font-bold text-white capitalize">{currentDate.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
          <button 
            onClick={() => openNewPost(currentDate)}
            className="bg-indigo-600 text-white px-4 py-2 rounded-md hover:bg-indigo-500 transition-colors flex items-center gap-2 text-sm font-medium"
          >
            <Plus size={16} /> Запланировать на сегодня
          </button>
        </div>

        {dayPosts.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-zinc-500 border-2 border-dashed border-zinc-800 rounded-lg">
            <CalendarIcon size={48} className="mb-4 opacity-20" />
            <p>Нет запланированных постов на этот день</p>
          </div>
        ) : (
          <div className="space-y-4 max-w-3xl">
            {dayPosts.map(post => {
              const time = post.scheduledAt 
                ? new Date(post.scheduledAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
                : new Date(post.createdAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
              
              return (
                <div key={post.id} className="flex gap-4 group">
                  <div className="w-16 pt-3 text-right text-zinc-400 font-mono text-sm">{time}</div>
                  <div className="relative">
                    <div className="w-px h-full bg-zinc-800 absolute left-1/2 transform -translate-x-1/2"></div>
                    <div className="w-3 h-3 rounded-full bg-indigo-500 absolute top-4 left-1/2 transform -translate-x-1/2 ring-4 ring-zinc-950"></div>
                  </div>
                  <div className="flex-1 pb-4">
                    <div onClick={() => openEditPost(post.id)} className="cursor-pointer hover:-translate-y-1 transition-transform">
                      <PostCard post={post} onClick={openEditPost} viewMode={viewMode} />
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-black text-white p-6 font-sans">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex justify-between items-center mb-4">
          <div>
            <h1 className="text-xl font-bold bg-gradient-to-r from-zinc-100 to-zinc-400 bg-clip-text text-transparent">maydiContent</h1>
            <p className="text-zinc-500 text-xs">Content Scheduler with AI</p>
          </div>

          <div className="flex items-center space-x-4">
            
            {/* View Mode Toggle */}
            <div className="flex bg-zinc-900 border border-zinc-800 rounded-lg p-0.5">
              <button 
                onClick={() => setViewMode('month')} 
                className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${viewMode === 'month' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'}`}
              >
                <LayoutGrid size={14} /> Месяц
              </button>
              <button 
                onClick={() => setViewMode('week')} 
                className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${viewMode === 'week' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'}`}
              >
                <CalendarIcon size={14} /> Неделя
              </button>
              <button 
                onClick={() => setViewMode('day')} 
                className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${viewMode === 'day' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'}`}
              >
                <List size={14} /> День
              </button>
            </div>

            <div className="flex items-center space-x-2 bg-zinc-900 rounded-lg p-0.5 border border-zinc-800">
              <button onClick={prevPeriod} className="p-1.5 hover:bg-zinc-800 rounded transition-colors"><ChevronLeft size={16} /></button>
              <span className="font-medium w-32 text-center capitalize text-xs">
                {formatPeriodLabel()}
              </span>
              <button onClick={nextPeriod} className="p-1.5 hover:bg-zinc-800 rounded transition-colors"><ChevronRight size={16} /></button>
            </div>
            <Link
              href="/profile"
              className="bg-zinc-900 border border-zinc-800 text-zinc-400 p-1.5 hover:text-white hover:bg-zinc-800 transition-colors flex items-center justify-center"
              title="Профиль"
            >
              <User size={18} />
            </Link>
            <button
              onClick={() => openNewPost(viewMode === 'day' ? currentDate : undefined)}
              className="bg-white text-black p-1.5 font-medium flex items-center justify-center hover:bg-zinc-200 transition-colors"
              title="Новый пост"
            >
              <Plus size={18} />
            </button>
          </div>
        </div>

        {/* Content Area */}
        {viewMode === 'month' && renderMonthView()}
        {viewMode === 'week' && renderWeekView()}
        {viewMode === 'day' && renderDayView()}

      </div>

      {isModalOpen && (
        <PostModal
          post={selectedPost}
          date={selectedDate}
          onClose={closeAndReload}
        />
      )}
    </div>
  )
}

'use client'

import { useEffect, useState } from 'react'
import { CheckCircle2, AlertCircle, X } from 'lucide-react'

const SERVICES: Record<string, string> = {
  linkedin: 'LinkedIn',
  x: 'X',
  threads: 'Threads',
  google: 'Google',
  gmail: 'Gmail',
  youtube: 'YouTube',
  calendar: 'Google Календарь'
}

const ERRORS: Record<string, string> = {
  oauth_failed: 'Вход отменён или ссылка устарела. Попробуйте ещё раз.',
  invalid_state: 'Ссылка входа устарела. Начните подключение заново.',
  not_configured: 'Не заданы ключи приложения в .env (CLIENT_ID и CLIENT_SECRET).',
  token_exchange_failed: 'Сервис не выдал доступ. Проверьте CLIENT_ID, CLIENT_SECRET и адрес возврата.',
  no_refresh_token: 'Google не выдал постоянный доступ. Отзовите доступ приложения в аккаунте Google и подключите заново.',
  profile_fetch_failed: 'Не удалось получить профиль. Проверьте права приложения.',
  internal_error: 'Внутренняя ошибка. Подробности в логах сервера.'
}

// Показывает результат входа через соцсеть по параметрам ?success= и ?error= в адресе
export function OAuthNotice() {
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    const url = new URL(window.location.href)
    const success = url.searchParams.get('success')
    const error = url.searchParams.get('error')
    const service = SERVICES[url.searchParams.get('service') || '']

    if (success?.endsWith('_connected')) {
      const name = SERVICES[success.replace('_connected', '')]
      if (name) setNotice({ ok: true, text: `${name}: подключено.` })
    } else if (error) {
      const reason = ERRORS[error] || ERRORS.internal_error
      setNotice({ ok: false, text: `${service ? `${service} не подключён` : 'Подключение не удалось'}. ${reason}` })
    } else {
      return
    }

    // Убираем параметры, чтобы сообщение не появлялось снова после обновления страницы
    for (const key of ['success', 'error', 'service']) url.searchParams.delete(key)
    window.history.replaceState(null, '', url.pathname + url.search)
  }, [])

  if (!notice) return null
  const Icon = notice.ok ? CheckCircle2 : AlertCircle

  return (
    <div
      role={notice.ok ? 'status' : 'alert'}
      className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] w-[min(92vw,560px)] flex items-start gap-3 p-4 rounded-lg border text-sm shadow-2xl ${notice.ok ? 'bg-emerald-950 border-emerald-700 text-emerald-200' : 'bg-rose-950 border-rose-700 text-rose-200'}`}
    >
      <Icon size={18} className="shrink-0 mt-0.5" />
      <span className="flex-1">{notice.text}</span>
      <button onClick={() => setNotice(null)} aria-label="Закрыть" className="shrink-0 opacity-70 hover:opacity-100"><X size={16} /></button>
    </div>
  )
}

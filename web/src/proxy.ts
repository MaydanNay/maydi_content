import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { jwtVerify } from 'jose'

const secretKey = process.env.JWT_SECRET || 'super-secret-key-for-development-only'
const key = new TextEncoder().encode(secretKey)

export default async function proxy(request: NextRequest) {
  // Allow external API routes and media uploads
  if (request.nextUrl.pathname.startsWith('/api/external') || request.nextUrl.pathname.startsWith('/api/uploads')) {
    return NextResponse.next()
  }

  const session = request.cookies.get('session')?.value

  // Защита всех путей, кроме /login и статики
  if (!session && !request.nextUrl.pathname.startsWith('/login')) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  if (session) {
    try {
      const { payload } = await jwtVerify(session, key, {
        algorithms: ['HS256'],
      })

      // Если пользователь авторизован, не пускаем его на /login
      if (request.nextUrl.pathname.startsWith('/login')) {
        return NextResponse.redirect(new URL('/', request.url))
      }

      // Защита админки
      if (request.nextUrl.pathname.startsWith('/admin') && payload.role !== 'ADMIN') {
        return NextResponse.redirect(new URL('/', request.url))
      }
    } catch (error) {
      // Если токен невалидный, редиректим на логин (и можно удалить куку)
      const response = NextResponse.redirect(new URL('/login', request.url))
      response.cookies.delete('session')
      return response
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - icon.png
     */
    '/((?!_next/static|_next/image|favicon.ico|icon.png).*)',
  ],
}

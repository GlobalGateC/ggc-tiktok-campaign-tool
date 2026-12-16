import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { proxyDecision } from './lib/auth/routes'

// Keeps the sign-in session fresh and sends signed-out visitors to /login (or 401 for API routes).
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (items) => {
        for (const { name, value } of items) request.cookies.set(name, value)
        response = NextResponse.next({ request })
        for (const { name, value, options } of items) response.cookies.set(name, value, options)
      },
    },
  })
  const { data } = await supabase.auth.getUser()

  const decision = proxyDecision(request.nextUrl.pathname, Boolean(data.user))
  if (decision === 'redirect-login') return NextResponse.redirect(new URL('/login', request.url))
  if (decision === 'redirect-home') return NextResponse.redirect(new URL('/campaigns', request.url))
  if (decision === 'unauthorized') return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
}

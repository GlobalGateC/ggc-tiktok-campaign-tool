export type ProxyDecision = 'allow' | 'redirect-login' | 'redirect-home' | 'unauthorized'

/** Cron routes check their own secret, so the sign-in proxy lets them through. */
const isCron = (path: string) => path.startsWith('/api/cron/')

/** What the proxy does with a request: only whether a session exists. Team membership is checked in the page or route itself. */
export function proxyDecision(pathname: string, signedIn: boolean): ProxyDecision {
  if (pathname === '/login') return signedIn ? 'redirect-home' : 'allow'
  if (isCron(pathname)) return 'allow'
  if (signedIn) return 'allow'
  return pathname.startsWith('/api/') ? 'unauthorized' : 'redirect-login'
}

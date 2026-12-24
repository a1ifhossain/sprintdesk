import { useQueryClient } from '@tanstack/react-query'
import { createContext, use, useEffect, useState, type ReactNode } from 'react'

import { refreshSession, request, setSession, whenSignedOut, type Session } from './api/client'
import type { User } from './api/hooks'

interface Auth {
  user: User | null
  enter: (path: '/auth/login/' | '/auth/register/', form: object) => Promise<void>
  leave: () => Promise<void>
}

const AuthContext = createContext<Auth | null>(null)

export function useAuth() {
  const auth = use(AuthContext)
  if (!auth) throw new Error('useAuth needs an AuthProvider.')
  return auth
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient()
  const [user, setUser] = useState<User | null>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    whenSignedOut(() => {
      setUser(null)
      client.clear()
    })
    refreshSession().then(
      (session) => setUser(session?.user ?? null),
      () => setFailed(true),
    )
  }, [client])

  if (failed) {
    return (
      <main className="center">
        <h1>SprintDesk is not responding</h1>
        <p>The server could not be reached. Check that it is running, then reload.</p>
        <button className="primary" onClick={() => location.reload()}>
          Reload
        </button>
      </main>
    )
  }
  if (user === undefined) return <main className="center">Loading…</main>

  const enter: Auth['enter'] = async (path, form) => {
    const session = await request<Session>(path, 'POST', form)
    setSession(session)
    setUser(session.user)
  }
  const leave = async () => {
    await request('/auth/logout/', 'POST')
    setSession(null)
    setUser(null)
    client.clear()
  }
  return <AuthContext value={{ user, enter, leave }}>{children}</AuthContext>
}

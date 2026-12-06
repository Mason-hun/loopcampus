import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { authApi, type SafeUser } from './auth-api'
import { AuthContext } from './auth-context'

const STORAGE_KEY = 'loopcampus.accessToken'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SafeUser | null>(null)
  const [isLoading, setIsLoading] = useState(() => Boolean(localStorage.getItem(STORAGE_KEY)))

  const logout = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY)
    setUser(null)
  }, [])

  useEffect(() => {
    const token = localStorage.getItem(STORAGE_KEY)
    if (!token) return
    let active = true
    authApi.me(token)
      .then((authenticatedUser) => { if (active) setUser(authenticatedUser) })
      .catch(() => { if (active) localStorage.removeItem(STORAGE_KEY) })
      .finally(() => { if (active) setIsLoading(false) })
    return () => { active = false }
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const result = await authApi.login({ email, password })
    localStorage.setItem(STORAGE_KEY, result.accessToken)
    setUser(result.user)
  }, [])

  const value = useMemo(() => ({ user, isLoading, login, logout }), [user, isLoading, login, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

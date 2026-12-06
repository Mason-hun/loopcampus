import { createContext } from 'react'
import type { SafeUser } from './auth-api'

export interface AuthContextValue {
  user: SafeUser | null
  isLoading: boolean
  login: (email: string, password: string) => Promise<void>
  logout: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)

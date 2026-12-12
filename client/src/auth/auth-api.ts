export const UNIVERSITY_DOMAIN = 'kisiiuniversity.ac.ke'

export interface SafeUser {
  id: string
  fullName: string
  email: string
  institution: string
  emailVerified: boolean
  createdAt: string
  updatedAt: string
}

export interface LoginResponse {
  accessToken: string
  tokenType: 'Bearer'
  expiresIn: number
  user: SafeUser
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')
export const ACCESS_TOKEN_STORAGE_KEY = 'loopcampus.accessToken'

export function getStoredAccessToken(): string | null {
  return typeof localStorage === 'undefined' ? null : localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY)
}

export class ApiError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function request<T>(path: string, body?: unknown, token?: string): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  } catch {
    throw new ApiError('Unable to reach LoopCampus. Check your connection and try again.')
  }

  if (!response.ok) {
    let message = 'Something went wrong. Please try again.'
    try {
      const payload = (await response.json()) as { message?: string | string[] }
      if (Array.isArray(payload.message)) message = payload.message.join(' ')
      else if (payload.message) message = payload.message
    } catch {
      // Keep the generic message when the server response is not JSON.
    }
    throw new ApiError(message, response.status)
  }
  return (await response.json()) as T
}

export const authApi = {
  register: (input: { fullName: string; email: string; password: string }) =>
    request<{ user: SafeUser; message: string }>('/auth/register', input),
  verifyEmail: (token: string) =>
    request<{ message: string }>('/auth/verify-email', { token }),
  resendVerification: (email: string) =>
    request<{ message: string }>('/auth/resend-verification', { email }),
  forgotPassword: (email: string) =>
    request<{ message: string }>('/auth/forgot-password', { email }),
  resetPassword: (input: { token: string; password: string }) =>
    request<{ message: string }>('/auth/reset-password', input),
  login: (input: { email: string; password: string }) =>
    request<LoginResponse>('/auth/login', input),
  me: (token: string) => request<SafeUser>('/auth/me', undefined, token),
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

export function validateUniversityEmail(email: string): string | null {
  const normalized = normalizeEmail(email)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) return 'Enter a valid email address.'
  if (normalized.split('@').at(-1) !== UNIVERSITY_DOMAIN) {
    return `Use your ${UNIVERSITY_DOMAIN} email address.`
  }
  return null
}

export function validatePassword(password: string): string | null {
  if (password.length < 12) return 'Use at least 12 characters.'
  if (new TextEncoder().encode(password).length > 72) return 'Password must be no more than 72 bytes.'
  return null
}

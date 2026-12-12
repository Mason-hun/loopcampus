// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StrictMode } from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'

const UNIVERSITY_EMAIL = 'STUDENT@KISIIUNIVERSITY.AC.KE'
const TOKEN = 'a'.repeat(43)

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } })
}

function safeUser() {
  return { id: 'user-1', fullName: 'Amina Otieno', email: 'student@kisiiuniversity.ac.ke', institution: 'Kisii University', emailVerified: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }
}

beforeEach(() => {
  window.history.replaceState({}, '', '/')
  localStorage.clear()
  sessionStorage.clear()
  vi.stubGlobal('fetch', vi.fn())
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('LoopCampus authentication forms', () => {
  it('rejects a non-university registration email before calling the API', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: /join the community/i }))
    await user.type(screen.getByLabelText(/full name/i), 'Amina Otieno')
    await user.type(screen.getByLabelText(/university email/i), 'amina@gmail.com')
    await user.type(screen.getByLabelText(/password/i), 'long-enough-password')
    await user.click(screen.getByRole('button', { name: /create account/i }))
    expect((await screen.findByRole('alert')).textContent).toContain('Use your kisiiuniversity.ac.ke email address.')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('normalizes registration email and sends the backend registration contract', async () => {
    const fetchMock = vi.mocked(fetch)
    fetchMock.mockResolvedValueOnce(jsonResponse({ user: safeUser(), message: 'Check your email.' }))
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: /join the community/i }))
    await user.type(screen.getByLabelText(/full name/i), 'Amina Otieno')
    await user.type(screen.getByLabelText(/university email/i), UNIVERSITY_EMAIL)
    await user.type(screen.getByLabelText(/password/i), 'a-secure-password')
    await user.click(screen.getByRole('button', { name: /create account/i }))
    expect((await screen.findByRole('status')).textContent).toContain('Check your email.')
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/register', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ fullName: 'Amina Otieno', email: 'student@kisiiuniversity.ac.ke', password: 'a-secure-password' }),
    }))
    expect(sessionStorage.getItem('loopcampus.pendingEmail')).toBe('student@kisiiuniversity.ac.ke')
  })

  it('submits a verification token without persisting it', async () => {
    const fetchMock = vi.mocked(fetch)
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: 'Email verified. You may now log in.' }))
    window.history.replaceState({}, '', '/verify-email')
    render(<App />)
    const user = userEvent.setup()
    await user.type(screen.getByLabelText(/verification code/i), TOKEN)
    await user.click(screen.getByRole('button', { name: /verify email/i }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Email verified.'))
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/verify-email', expect.objectContaining({ body: JSON.stringify({ token: TOKEN }) }))
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })

  it('consumes an email link once under React Strict Mode', async () => {
    const fetchMock = vi.mocked(fetch)
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: 'Email verified. You may now log in.' }))
    window.history.replaceState({}, '', `/verify-email?token=${TOKEN}`)
    render(<StrictMode><App /></StrictMode>)
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Email verified.'))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(window.location.search).toBe('')
  })

  it('resends verification with the email contract without implying verification succeeded', async () => {
    const fetchMock = vi.mocked(fetch)
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: 'If an unverified account exists for that email, a verification message has been sent.' }))
    sessionStorage.setItem('loopcampus.pendingEmail', 'student@kisiiuniversity.ac.ke')
    window.history.replaceState({}, '', '/verify-email')
    render(<App />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /^resend$/i }))
    expect((await screen.findByRole('status')).textContent).toContain('If an unverified account exists')
    expect(screen.queryByText('All set')).toBeNull()
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/resend-verification', expect.objectContaining({
      body: JSON.stringify({ email: 'student@kisiiuniversity.ac.ke' }),
    }))
  })

  it('restores the protected account using /auth/me and supports logout', async () => {
    localStorage.setItem('loopcampus.accessToken', 'stored-bearer-token')
    window.history.replaceState({}, '', '/account')
    const fetchMock = vi.mocked(fetch)
    fetchMock.mockResolvedValueOnce(jsonResponse(safeUser()))
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Welcome, Amina.' })).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/me', expect.objectContaining({ headers: { Authorization: 'Bearer stored-bearer-token' } }))
    await userEvent.click(screen.getByRole('button', { name: /log out/i }))
    await waitFor(() => expect(localStorage.getItem('loopcampus.accessToken')).toBeNull())
    expect(await screen.findByRole('heading', { name: /good things/i })).toBeTruthy()
  })

  it('stores the Bearer token returned by successful login and opens the account', async () => {
    const fetchMock = vi.mocked(fetch)
    fetchMock.mockResolvedValueOnce(jsonResponse({ accessToken: 'issued-token', tokenType: 'Bearer', expiresIn: 900, user: safeUser() }))
    window.history.replaceState({}, '', '/login')
    render(<App />)
    const user = userEvent.setup()
    await user.type(screen.getByLabelText(/university email/i), UNIVERSITY_EMAIL)
    await user.type(screen.getByLabelText(/password/i), 'a-secure-password')
    await user.click(screen.getAllByRole('button', { name: /^log in/i }).at(-1)!)
    expect(await screen.findByRole('heading', { name: 'Welcome, Amina.' })).toBeTruthy()
    expect(localStorage.getItem('loopcampus.accessToken')).toBe('issued-token')
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/login', expect.objectContaining({
      body: JSON.stringify({ email: 'student@kisiiuniversity.ac.ke', password: 'a-secure-password' }),
    }))
  })

  it('requests a password reset without exposing whether the account exists', async () => {
    const fetchMock = vi.mocked(fetch)
    fetchMock.mockResolvedValueOnce(jsonResponse({
      message: 'If an eligible account exists for that email, a password reset link has been sent.',
    }))
    window.history.replaceState({}, '', '/login')
    render(<App />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /forgot your password/i }))
    await user.type(screen.getByLabelText(/university email/i), UNIVERSITY_EMAIL)
    await user.click(screen.getByRole('button', { name: /send reset link/i }))

    expect((await screen.findByRole('status')).textContent).toContain(
      'If an eligible account exists',
    )
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/forgot-password', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ email: 'student@kisiiuniversity.ac.ke' }),
    }))
  })

  it('resets the password from a fragment token without persisting it', async () => {
    const fetchMock = vi.mocked(fetch)
    fetchMock.mockResolvedValueOnce(jsonResponse({
      message: 'Your password has been reset. You may now log in.',
    }))
    window.history.replaceState({}, '', `/reset-password#token=${TOKEN}`)
    render(<App />)
    const user = userEvent.setup()
    await user.type(screen.getByLabelText(/^new password$/i), 'a-secure-password')
    await user.type(screen.getByLabelText(/confirm new password/i), 'a-secure-password')
    await user.click(screen.getByRole('button', { name: /reset password/i }))

    expect((await screen.findByRole('status')).textContent).toContain(
      'Your password has been reset',
    )
    await waitFor(() => expect(window.location.hash).toBe(''))
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/reset-password', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ token: TOKEN, password: 'a-secure-password' }),
    }))
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })

  it('redirects unauthenticated visitors away from the requests route', async () => {
    window.history.replaceState({}, '', '/requests')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Good to see you.' })).toBeTruthy()
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
  })

  it('shows the signed-in Requests navigation and opens the protected requests page', async () => {
    localStorage.setItem('loopcampus.accessToken', 'stored-bearer-token')
    window.history.replaceState({}, '', '/account')
    const fetchMock = vi.mocked(fetch)
    fetchMock.mockImplementation(async (input) => String(input) === '/api/auth/me'
      ? jsonResponse(safeUser())
      : jsonResponse([]))
    const user = userEvent.setup()
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Welcome, Amina.' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Requests' }))
    expect(await screen.findByRole('tab', { name: 'My Requests' })).toBeTruthy()
    expect(window.location.pathname).toBe('/requests')
    expect(fetchMock).toHaveBeenCalledWith('/api/requests/mine', expect.objectContaining({
      headers: { Authorization: 'Bearer stored-bearer-token' },
    }))
  })

  it('shows My Exchanges in signed-in navigation and opens the protected exchange page', async () => {
    localStorage.setItem('loopcampus.accessToken', 'stored-bearer-token')
    window.history.replaceState({}, '', '/account')
    const fetchMock = vi.mocked(fetch)
    fetchMock.mockImplementation(async (input) => String(input) === '/api/auth/me'
      ? jsonResponse(safeUser())
      : jsonResponse([]))
    const user = userEvent.setup()
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Welcome, Amina.' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'My Exchanges' }))
    expect(await screen.findByRole('heading', { name: 'No exchanges yet.' })).toBeTruthy()
    expect(window.location.pathname).toBe('/exchanges')
    expect(fetchMock).toHaveBeenCalledWith('/api/transactions/mine', expect.objectContaining({
      headers: { Authorization: 'Bearer stored-bearer-token' },
    }))
  })

  it('redirects unauthenticated visitors away from My Exchanges', async () => {
    window.history.replaceState({}, '', '/exchanges')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Good to see you.' })).toBeTruthy()
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
  })

  it('shows Workspace in signed-in navigation and opens the protected Workspace route', async () => {
    localStorage.setItem('loopcampus.accessToken', 'stored-bearer-token')
    window.history.replaceState({}, '', '/account')
    const fetchMock = vi.mocked(fetch)
    fetchMock.mockImplementation(async (input) => String(input) === '/api/auth/me'
      ? jsonResponse(safeUser())
      : jsonResponse([]))
    const user = userEvent.setup()
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Welcome, Amina.' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Workspace' }))
    expect(await screen.findByRole('heading', { name: 'Your shelf is still open.' })).toBeTruthy()
    expect(window.location.pathname).toBe('/workspace')
    expect(fetchMock).toHaveBeenCalledWith('/api/listings/mine', expect.objectContaining({
      headers: { Authorization: 'Bearer stored-bearer-token' },
    }))
  })

  it('redirects unauthenticated visitors away from Workspace', async () => {
    window.history.replaceState({}, '', '/workspace')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Good to see you.' })).toBeTruthy()
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
  })
})

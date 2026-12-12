import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, authApi, normalizeEmail, validatePassword, validateUniversityEmail } from './auth/auth-api'
import { AuthProvider } from './auth/auth-provider'
import { useAuth } from './auth/use-auth'
import { MarketplacePage } from './listings/marketplace-page'
import { CreateListingPage } from './listings/create-listing-page'
import { ListingDetailPage } from './listings/listing-detail-page'
import { RequestsPage } from './requests/requests-page'
import { ExchangesPage } from './exchanges/exchanges-page'
import { WorkspacePage } from './workspace/workspace-page'
import './App.css'
import './visual-refinements.css'

type View = 'home' | 'marketplace' | 'create-listing' | 'listing' | 'requests' | 'exchanges' | 'workspace' | 'register' | 'login' | 'forgot-password' | 'reset-password' | 'verify' | 'account'

function currentView(path = window.location.pathname): View {
  if (path === '/listings/new') return 'create-listing'
  if (path === '/requests') return 'requests'
  if (path === '/exchanges') return 'exchanges'
  if (path === '/workspace') return 'workspace'
  if (/^\/listings\/[^/]+\/?$/.test(path)) return 'listing'
  if (path === '/marketplace') return 'marketplace'
  if (path === '/register') return 'register'
  if (path === '/login') return 'login'
  if (path === '/forgot-password') return 'forgot-password'
  if (path === '/reset-password') return 'reset-password'
  if (path === '/verify-email') return 'verify'
  if (path === '/account') return 'account'
  return 'home'
}

function listingIdFromPath(path: string): string | null {
  const match = path.match(/^\/listings\/([^/]+)\/?$/)
  if (!match) return null
  try {
    const id = decodeURIComponent(match[1])
    return /^[a-z0-9_-]{1,128}$/i.test(id) ? id : null
  } catch {
    return null
  }
}

function navigate(path: string) {
  window.history.pushState({}, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

function AppContent() {
  const [routePath, setRoutePath] = useState(() => window.location.pathname)
  const [view, setView] = useState(() => currentView(window.location.pathname))
  const { user, isLoading, logout } = useAuth()

  useEffect(() => {
    const onPopState = () => {
      const path = window.location.pathname
      setRoutePath(path)
      setView(currentView(path))
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    if (!isLoading && (view === 'account' || view === 'create-listing' || view === 'requests' || view === 'exchanges' || view === 'workspace') && !user) {
      navigate('/login')
    } else if (!isLoading && user && (view === 'login' || view === 'register' || view === 'home')) {
      navigate('/account')
    }
  }, [isLoading, user, view])

  const go = (path: string) => {
    navigate(path)
    setRoutePath(path)
    setView(currentView(path))
  }

  return (
    <div className="site-shell">
      <header className="topbar">
        <button className="brand" onClick={() => go('/')} aria-label="LoopCampus home">
          <span className="brand-mark" aria-hidden="true">↻</span><span>loop<span className="brand-light">campus</span></span>
        </button>
        <nav aria-label="Main navigation">
          <button className="nav-link" onClick={() => go('/marketplace')}>Browse</button>
          {user ? <>
            <button className="nav-link" onClick={() => go('/listings/new')}>List an item</button>
            <button className="nav-link" onClick={() => go('/requests')}>Requests</button>
            <button className="nav-link" onClick={() => go('/exchanges')}>My Exchanges</button>
            <button className="nav-link" onClick={() => go('/workspace')}>Workspace</button>
            <button className="nav-link" onClick={() => go('/account')}>My account</button>
          </> : <>
            <button className="nav-link" onClick={() => go('/login')}>Log in</button>
            <button className="nav-cta" onClick={() => go('/register')}>Join the community <span aria-hidden="true">↗</span></button>
          </>}
        </nav>
      </header>

      {view === 'register' && <RegisterPage onNavigate={go} />}
      {view === 'login' && <LoginPage onNavigate={go} />}
      {view === 'forgot-password' && <ForgotPasswordPage onNavigate={go} />}
      {view === 'reset-password' && <ResetPasswordPage onNavigate={go} />}
      {view === 'verify' && <VerifyPage onNavigate={go} />}
      {view === 'account' && (isLoading ? <LoadingPage /> : user ? <AccountPage user={user} onLogout={() => { logout(); go('/') }} /> : <LoadingPage />)}
      {view === 'create-listing' && (isLoading ? <LoadingPage /> : user ? <CreateListingPage onNavigate={go} /> : <LoadingPage />)}
      {view === 'requests' && (isLoading ? <LoadingPage /> : user ? <RequestsPage onNavigate={go} /> : <LoadingPage />)}
      {view === 'exchanges' && (isLoading ? <LoadingPage /> : user ? <ExchangesPage /> : <LoadingPage />)}
      {view === 'workspace' && (isLoading ? <LoadingPage /> : user ? <WorkspacePage onNavigate={go} /> : <LoadingPage />)}
      {view === 'home' && <HomePage onNavigate={go} />}
      {view === 'marketplace' && <MarketplacePage onNavigate={go} />}
      {view === 'listing' && <ListingDetailPage key={routePath} listingId={listingIdFromPath(routePath)} onNavigate={go} />}

      <footer className="footer"><span>LoopCampus · Kisii University</span><span>Make good things go further.</span></footer>
    </div>
  )
}

function HomePage({ onNavigate }: { onNavigate: (path: string) => void }) {
  return <main className="home-layout">
    <section className="home-copy">
      <div className="eyebrow"><span className="eyebrow-dot" /> A more thoughtful campus marketplace</div>
      <h1>Good things<br />find a <em>next life.</em></h1>
      <p className="intro">Pass along what you no longer need. Find what you do. A campus community built around making useful things go further.</p>
      <div className="home-actions"><button className="primary-button" onClick={() => onNavigate('/register')}>Create your account <span>↗</span></button><button className="text-button" onClick={() => onNavigate('/login')}>Already a member? Log in</button></div>
      <div className="trust-note"><span className="trust-icon">✳</span><span>For the Kisii University community<br /><small>University email verification required</small></span></div>
    </section>
    <aside className="home-art" aria-label="Illustration of reusable campus belongings">
      <div className="sun-disc" />
      <div className="art-note note-top">A book, passed on.</div>
      <div className="book book-back" /><div className="book book-front"><span>THE<br />OPEN<br />SHELF</span><i>FIELD NOTES · 04</i></div>
      <div className="plant-pot"><div className="plant-stem stem-one"/><div className="plant-stem stem-two"/><div className="leaf leaf-one"/><div className="leaf leaf-two"/><div className="leaf leaf-three"/><div className="pot"/></div>
      <div className="art-note note-bottom">A little less waste.<br />A lot more possibility.</div>
      <span className="art-spark spark-one">✳</span><span className="art-spark spark-two">✳</span>
      <div className="art-caption">CIRCULAR LIVING, CAMPUS WIDE <span>01 / 03</span></div>
    </aside>
  </main>
}

function RegisterPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setSuccess('')
    const emailError = validateUniversityEmail(email)
    const passwordError = validatePassword(password)
    if (fullName.trim().length < 2 || fullName.trim().length > 100) { setError('Enter your name (2–100 characters).'); return }
    if (emailError || passwordError) { setError(emailError || passwordError || 'Check your details and try again.'); return }
    setBusy(true)
    try {
      const result = await authApi.register({ fullName: fullName.trim(), email: normalizeEmail(email), password })
      setSuccess(result.message)
      sessionStorage.setItem('loopcampus.pendingEmail', normalizeEmail(email))
      setPassword('')
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Registration could not be completed.') }
    finally { setBusy(false) }
  }

  return <AuthLayout kicker="A good thing starts here" title="Join the loop." copy="Create your account with your Kisii University email. We’ll send you a link to verify it." onNavigate={onNavigate}>
    {success ? <div className="notice success" role="status"><span className="notice-icon">✓</span><div><strong>Check your inbox</strong><p>{success}</p><button className="inline-link" onClick={() => onNavigate('/verify-email')}>Enter verification code instead</button></div></div> : <form onSubmit={submit} noValidate>
      <Field label="Full name" value={fullName} onChange={setFullName} placeholder="e.g. Amina Otieno" autoComplete="name" />
      <Field label="University email" value={email} onChange={setEmail} placeholder="you@kisiiuniversity.ac.ke" type="email" autoComplete="email" />
      <Field label="Password" value={password} onChange={setPassword} placeholder="At least 12 characters" type="password" autoComplete="new-password" hint="12 characters minimum · 72 bytes maximum" />
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <button className="primary-button form-submit" disabled={busy}>{busy ? <><span className="spinner"/> Creating account…</> : <>Create account <span>↗</span></>}</button>
      <p className="form-footnote">By continuing, you agree to use LoopCampus respectfully and responsibly.</p>
    </form>}
    <p className="switch-prompt">Already have an account? <button className="inline-link" onClick={() => onNavigate('/login')}>Log in</button></p>
  </AuthLayout>
}

function LoginPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showResend, setShowResend] = useState(false)
  const { login } = useAuth()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setShowResend(false)
    const emailError = validateUniversityEmail(email)
    if (emailError) { setError(emailError); return }
    if (!password) { setError('Enter your password.'); return }
    setBusy(true)
    try { await login(normalizeEmail(email), password); onNavigate('/account') }
    catch (caught) {
      setError(caught instanceof Error ? caught.message : 'We could not log you in.')
      setShowResend(caught instanceof ApiError && caught.status === 401)
    } finally { setBusy(false) }
  }

  return <AuthLayout kicker="Welcome back" title="Good to see you." copy="Log in to pick up where you left off." onNavigate={onNavigate}>
    <form onSubmit={submit} noValidate>
      <Field label="University email" value={email} onChange={setEmail} placeholder="you@kisiiuniversity.ac.ke" type="email" autoComplete="email" />
      <Field label="Password" value={password} onChange={setPassword} placeholder="Your password" type="password" autoComplete="current-password" />
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {showResend && <p className="resend-hint">If your account is still unverified, you can <button type="button" className="inline-link" onClick={() => { sessionStorage.setItem('loopcampus.pendingEmail', normalizeEmail(email)); onNavigate('/verify-email') }}>request a new verification email</button>.</p>}
      <button className="primary-button form-submit" disabled={busy}>{busy ? <><span className="spinner"/> Logging in…</> : <>Log in <span>↗</span></>}</button>
    </form>
    <p className="switch-prompt"><button className="inline-link" onClick={() => onNavigate('/forgot-password')}>Forgot your password?</button></p>
    <p className="switch-prompt">New to LoopCampus? <button className="inline-link" onClick={() => onNavigate('/register')}>Create an account</button></p>
  </AuthLayout>
}

function ForgotPasswordPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    const emailError = validateUniversityEmail(email)
    if (emailError) {
      setError(emailError)
      return
    }

    setBusy(true)
    try {
      const result = await authApi.forgotPassword(normalizeEmail(email))
      setMessage(result.message)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The request could not be completed.')
    } finally {
      setBusy(false)
    }
  }

  return <AuthLayout kicker="Account recovery" title="Reset your password." copy="Enter your university email. If an eligible account exists, we’ll send a reset link." onNavigate={onNavigate}>
    {message ? <div className="notice success" role="status"><span className="notice-icon">✓</span><div><strong>Check your inbox</strong><p>{message}</p></div></div> : <form onSubmit={submit} noValidate>
      <Field label="University email" value={email} onChange={setEmail} placeholder="you@kisiiuniversity.ac.ke" type="email" autoComplete="email" />
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <button className="primary-button form-submit" disabled={busy}>{busy ? <><span className="spinner"/> Sending…</> : <>Send reset link <span>↗</span></>}</button>
    </form>}
    <p className="switch-prompt">Remembered your password? <button className="inline-link" onClick={() => onNavigate('/login')}>Log in</button></p>
  </AuthLayout>
}

function ResetPasswordPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const tokenFromUrl = new URLSearchParams(window.location.hash.slice(1)).get('token') || ''
  const [token, setToken] = useState(tokenFromUrl)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (tokenFromUrl) window.history.replaceState({}, '', '/reset-password')
  }, [tokenFromUrl])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (!/^[A-Za-z0-9_-]{43}$/.test(token.trim())) {
      setError('Open the reset link from your email or enter its reset code.')
      return
    }
    const passwordError = validatePassword(password)
    if (passwordError) {
      setError(passwordError)
      return
    }
    if (password !== confirmPassword) {
      setError('The passwords do not match.')
      return
    }

    setBusy(true)
    try {
      const result = await authApi.resetPassword({ token: token.trim(), password })
      setMessage(result.message)
      setToken('')
      setPassword('')
      setConfirmPassword('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The password could not be reset.')
    } finally {
      setBusy(false)
    }
  }

  return <AuthLayout kicker="Account recovery" title="Choose a new password." copy="Use the one-time reset link sent to your university email." onNavigate={onNavigate}>
    {message ? <div className="notice success" role="status"><span className="notice-icon">✓</span><div><strong>Password updated</strong><p>{message}</p><button className="inline-link" onClick={() => onNavigate('/login')}>Continue to log in</button></div></div> : <form onSubmit={submit} noValidate>
      <Field label="Reset code" value={token} onChange={setToken} placeholder="Code from your reset link" autoComplete="one-time-code" />
      <Field label="New password" value={password} onChange={setPassword} placeholder="At least 12 characters" type="password" autoComplete="new-password" hint="12 characters minimum · 72 bytes maximum" />
      <Field label="Confirm new password" value={confirmPassword} onChange={setConfirmPassword} placeholder="Enter your new password again" type="password" autoComplete="new-password" />
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <button className="primary-button form-submit" disabled={busy}>{busy ? <><span className="spinner"/> Updating…</> : <>Reset password <span>↗</span></>}</button>
    </form>}
    {!message && <p className="switch-prompt">Need another link? <button className="inline-link" onClick={() => onNavigate('/forgot-password')}>Request a new one</button></p>}
  </AuthLayout>
}

function VerifyPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const tokenFromUrl = new URLSearchParams(window.location.search).get('token') || ''
  const [token, setToken] = useState(tokenFromUrl)
  const [email, setEmail] = useState(sessionStorage.getItem('loopcampus.pendingEmail') || '')
  const [busy, setBusy] = useState(false)
  const [isCheckingLink, setIsCheckingLink] = useState(Boolean(tokenFromUrl))
  const [resending, setResending] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [verified, setVerified] = useState(false)
  const autoVerification = useRef<Promise<{ message: string }> | null>(null)

  useEffect(() => {
    if (!tokenFromUrl) return
    let active = true
    autoVerification.current ??= authApi.verifyEmail(tokenFromUrl)
    autoVerification.current
      .then((result) => { if (active) { setMessage(result.message); setVerified(true); setIsCheckingLink(false); window.history.replaceState({}, '', '/verify-email') } })
      .catch((caught) => { if (active) { setError(caught instanceof Error ? caught.message : 'This link could not be verified.'); setIsCheckingLink(false); window.history.replaceState({}, '', '/verify-email') } })
    return () => { active = false }
  }, [tokenFromUrl])

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setMessage('')
    if (!/^[A-Za-z0-9_-]{43}$/.test(token.trim())) { setError('Enter the 43-character code from your verification email.'); return }
    setBusy(true)
    try { const result = await authApi.verifyEmail(token.trim()); setMessage(result.message); setVerified(true) }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Verification could not be completed.') }
    finally { setBusy(false) }
  }

  async function resend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setMessage(''); const emailError = validateUniversityEmail(email)
    if (emailError) { setError(emailError); return }
    setResending(true)
    try { const result = await authApi.resendVerification(normalizeEmail(email)); setMessage(result.message) }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'We could not send a new email.') }
    finally { setResending(false) }
  }

  return <AuthLayout kicker="One last step" title="Verify your email." copy="Verification confirms you can access this university mailbox. It does not confirm enrolment." onNavigate={onNavigate}>
    {isCheckingLink && tokenFromUrl ? <p className="notice" role="status">Checking your verification link…</p> : verified ? <div className="notice success" role="status"><span className="notice-icon">✓</span><div><strong>All set</strong><p>{message}</p><button className="inline-link" onClick={() => onNavigate('/login')}>Continue to log in</button></div></div> : <>
      {message && <p className="notice success" role="status">{message}</p>}
      <form onSubmit={verify} noValidate>
        <Field label="Verification code" value={token} onChange={setToken} placeholder="Paste the code from your email" autoComplete="one-time-code" />
        <p className="field-hint">If you opened the link from your email, we’ll verify it automatically.</p>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <button className="primary-button form-submit" disabled={busy}>{busy ? <><span className="spinner"/> Verifying…</> : <>Verify email <span>↗</span></>}</button>
      </form>
      <div className="resend-panel"><h3>Need a fresh link?</h3><p>We’ll send a new one if an unverified account exists for that address.</p>
        <form onSubmit={resend} className="resend-form" noValidate><label className="sr-only" htmlFor="resend-email">University email</label><input id="resend-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@kisiiuniversity.ac.ke" autoComplete="email"/><button className="outline-button" disabled={resending}>{resending ? 'Sending…' : 'Resend'}</button></form>
      </div>
    </>}
  </AuthLayout>
}

function AccountPage({ user, onLogout }: { user: NonNullable<ReturnType<typeof useAuth>['user']>; onLogout: () => void }) {
  return <main className="account-page"><div className="account-card"><div className="account-symbol">↻</div><p className="eyebrow">Your LoopCampus account</p><h1>Welcome, {user.fullName.split(' ')[0]}.</h1><p className="intro">You’re part of a community helping useful things find their next home.</p><div className="account-detail"><span>University email</span><strong>{user.email}</strong></div><div className="account-detail"><span>Email status</span><strong className="verified"><i/> Verified</strong></div><div className="account-note">Email verification confirms access to this inbox. It is not proof of current student enrolment.</div><button className="outline-button logout-button" onClick={onLogout}>Log out <span>↗</span></button></div></main>
}

function LoadingPage() { return <main className="loading-page" role="status"><span className="spinner dark"/> Restoring your session…</main> }

function AuthLayout({ kicker, title, copy, onNavigate, children }: { kicker: string; title: string; copy: string; onNavigate: (path: string) => void; children: React.ReactNode }) {
  return <main className="auth-layout"><aside className="auth-aside"><button className="aside-back" onClick={() => onNavigate('/')}>← <span>Back to LoopCampus</span></button><div className="aside-message"><span className="aside-mark">↻</span><p>Keep good things<br /><em>in circulation.</em></p><span className="aside-small">KISII UNIVERSITY · CIRCULAR CAMPUS</span></div><span className="aside-bottom">A little more reuse. A little less waste.</span></aside>
    <section className="auth-main"><div className="auth-form-wrap"><p className="eyebrow">{kicker}</p><h1>{title}</h1><p className="auth-copy">{copy}</p>{children}</div></section></main>
}

function Field({ label, value, onChange, placeholder, type = 'text', autoComplete, hint }: { label: string; value: string; onChange: (value: string) => void; placeholder: string; type?: string; autoComplete?: string; hint?: string }) {
  const id = label.toLowerCase().replaceAll(' ', '-')
  return <div className="field"><label htmlFor={id}>{label}</label><input id={id} type={type} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} autoComplete={autoComplete} required />{hint && <span className="field-hint">{hint}</span>}</div>
}

function ErrorMessage({ children }: { children: React.ReactNode }) { return <p className="notice error" role="alert"><span aria-hidden="true">!</span>{children}</p> }

export default function App() { return <AuthProvider><AppContent /></AuthProvider> }

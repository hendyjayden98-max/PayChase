import { useState } from 'react';
import { useAuth } from './AuthContext.js';
import { authErrorMessage, getAuthGateState } from './access-policy.js';
import './AuthGate.css';

export default function AuthGate({ children }) {
  const { user, ready, authError, configured, retryAuth } = useAuth();
  const gateState = getAuthGateState({ user, ready, authError });

  if (gateState === 'loading') {
    return (
      <AuthShell>
        <div className="pc-auth-eyebrow">SECURE ACCESS</div>
        <h1>Preparing your workspace</h1>
        <p className="pc-auth-copy">Checking your secure PayChase session...</p>
        <div className="pc-auth-loader"><span /></div>
      </AuthShell>
    );
  }

  if (gateState === 'error') {
    return (
      <AuthShell>
        <div className="pc-auth-eyebrow">CONNECTION STATUS</div>
        <h1>Unable to check your session</h1>
        <p className="pc-auth-error">{authErrorMessage(authError)}</p>
        <button className="pc-auth-primary" type="button" onClick={retryAuth}>
          Try again <span>→</span>
        </button>
      </AuthShell>
    );
  }

  if (gateState === 'anonymous') {
    return <AuthScreen configured={configured} />;
  }

  if (gateState === 'verification') {
    return <VerificationScreen />;
  }

  return children;
}

function AuthShell({ children }) {
  return (
    <main className="auth-screen auth-redesign pc-auth-page">
      <div className="pc-auth-background" aria-hidden="true">
        <span className="pc-auth-glow pc-auth-glow-one" />
        <span className="pc-auth-glow pc-auth-glow-two" />
        <span className="pc-auth-grid" />
      </div>

      <section className="pc-auth-card">
        <header className="pc-auth-brand">
          <div className="pc-auth-logo">P</div>
          <div>
            <div className="pc-auth-brand-name">PayChase</div>
            <div className="pc-auth-brand-caption">BUSINESS MANAGEMENT</div>
          </div>
        </header>

        <div className="pc-auth-content">{children}</div>

        <div className="pc-auth-card-footer">
          <span className="pc-auth-footer-line" />
          <span>SECURE ACCOUNT ACCESS</span>
          <span className="pc-auth-footer-line" />
        </div>
      </section>

      <div className="pc-auth-copyright">
        © {new Date().getFullYear()} PayChase
        <span>Thoughtful tools for better business management.</span>
      </div>
    </main>
  );
}

function AuthScreen({ configured }) {
  const { login, register, resetPassword } = useAuth();
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function switchMode(nextMode) {
    setMode(nextMode);
    setError('');
    setNotice('');
    setPassword('');
    setConfirmPassword('');
    setAgeConfirmed(false);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setNotice('');

    const trimmedEmail = email.trim();

    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }

    if (mode !== 'reset' && password.length < 6) {
      setError('Use a password of at least 6 characters.');
      return;
    }

    if (mode === 'register' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    if (mode === 'register' && !ageConfirmed) {
      setError('You must confirm that you are at least 18 years old to create a PayChase account.');
      return;
    }

    if (!configured) {
      setError('Add your Firebase web config to .env, then restart the dev server.');
      return;
    }

    setSubmitting(true);

    try {
      if (mode === 'login') {
        await login(trimmedEmail, password);
      } else if (mode === 'register') {
        await register(trimmedEmail, password);
      } else {
        await resetPassword(trimmedEmail);
        setPassword('');
        setNotice('If an account exists for that email, a password reset link has been sent.');
      }
    } catch (caught) {
      if (mode === 'reset' && caught?.code === 'auth/user-not-found') {
        setNotice('If an account exists for that email, a password reset link has been sent.');
      } else {
        setError(authErrorMessage(caught));
      }
    } finally {
      setSubmitting(false);
    }
  }

  const title =
    mode === 'register' ? 'Create your account'
      : mode === 'reset' ? 'Reset your password'
        : 'Welcome back';

  const submitLabel =
    mode === 'register' ? 'Create account'
      : mode === 'reset' ? 'Send reset link'
        : 'Sign in securely';

  return (
    <AuthShell>
      <div className="pc-auth-eyebrow">
        <span className="pc-auth-status-dot" />
        {mode === 'login' ? 'YOUR WORKSPACE AWAITS' : mode === 'register' ? 'GET STARTED' : 'ACCOUNT RECOVERY'}
      </div>

      <h1>{title}</h1>

      <p className="pc-auth-copy">
        {mode === 'reset'
          ? 'Enter your email address and we will send instructions to reset your password.'
          : mode === 'register'
            ? 'Set up your PayChase business account.'
            : 'Sign in to continue to your PayChase workspace.'}
      </p>

      {mode === 'register' && (
        <div className="pc-auth-policy">
          Before creating an account, review the{' '}
          <a href="/legal/terms.html">Terms and Conditions</a> and{' '}
          <a href="/legal/privacy.html">Privacy Policy</a>. Creating an account
          does not start a paid subscription; Terms acknowledgement is requested
          separately at checkout.
        </div>
      )}

      {!configured && (
        <div className="pc-auth-notice">
          Firebase is not configured yet. Add the web app values to .env, then restart the app.
        </div>
      )}

      <form className="pc-auth-form" onSubmit={handleSubmit}>
        <label htmlFor="auth-email">Email address</label>
        <input
          id="auth-email"
          type="email"
          placeholder="you@example.com"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />

        {mode !== 'reset' && (
          <>
            <label htmlFor="auth-password">Password</label>
            <div className="pc-auth-password-wrap">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                placeholder="Enter your password"
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={6}
                required
              />
              <button
                className="pc-auth-eye"
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                {showPassword ? (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8" />
                    <path d="M9.9 5.2A10.8 10.8 0 0112 5c5.5 0 9 7 9 7a15 15 0 01-3.1 3.8M6.2 6.2C3.9 7.8 3 12 3 12s3.5 7 9 7a9.8 9.8 0 004.1-.9" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
          </>
        )}

        {mode === 'register' && (
          <>
            <label htmlFor="auth-confirm">Confirm password</label>
            <div className="pc-auth-password-wrap">
              <input
                id="auth-confirm"
                type={showConfirmPassword ? 'text' : 'password'}
                placeholder="Enter your password again"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={6}
                required
              />
              <button
                className="pc-auth-eye"
                type="button"
                onClick={() => setShowConfirmPassword((visible) => !visible)}
                aria-label={showConfirmPassword ? 'Hide confirmation password' : 'Show confirmation password'}
                aria-pressed={showConfirmPassword}
              >
                {showConfirmPassword ? (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8" />
                    <path d="M9.9 5.2A10.8 10.8 0 0112 5c5.5 0 9 7 9 7a15 15 0 01-3.1 3.8M6.2 6.2C3.9 7.8 3 12 3 12s3.5 7 9 7a9.8 9.8 0 004.1-.9" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>

            <label className="pc-auth-age">
              <input
                type="checkbox"
                checked={ageConfirmed}
                onChange={(event) => setAgeConfirmed(event.target.checked)}
                required
              />
              <span>
                I confirm that I am at least 18 years old. I understand
                that PayChase is exclusively for adults aged 18 and older.
              </span>
            </label>
          </>
        )}

        {error && <p className="pc-auth-error" role="alert">{error}</p>}
        {notice && <p className="pc-auth-notice" role="status">{notice}</p>}

        <button className="pc-auth-primary" type="submit" disabled={submitting}>
          <span>{submitting ? 'Please wait...' : submitLabel}</span>
          <span className="pc-auth-arrow" aria-hidden="true">→</span>
        </button>
      </form>

      <div className="pc-auth-links">
        {mode !== 'login' && (
          <button type="button" onClick={() => switchMode('login')}>
            Back to sign in
          </button>
        )}
        {mode !== 'register' && (
          <button type="button" onClick={() => switchMode('register')}>
            Create an account
          </button>
        )}
        {mode !== 'reset' && (
          <button type="button" onClick={() => switchMode('reset')}>
            Forgot password?
          </button>
        )}
      </div>
    </AuthShell>
  );
}

function VerificationScreen() {
  const { user, refreshUser, resendVerificationEmail, logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function handleResend() {
    setBusy(true);
    setError('');
    setNotice('');

    try {
      await resendVerificationEmail();
      setNotice('Verification email sent. Check your inbox and spam folder.');
    } catch (caught) {
      setError(authErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleRefresh() {
    setBusy(true);
    setError('');
    setNotice('');

    try {
      await refreshUser();

      if (!user.emailVerified) {
        setNotice('Your email is not verified yet. Open the link in your inbox, then try again.');
      }
    } catch (caught) {
      setError(authErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setBusy(true);
    setError('');

    try {
      await logout();
    } catch (caught) {
      setError(authErrorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <AuthShell>
      <div className="pc-auth-eyebrow">ONE MORE STEP</div>
      <h1>Verify your email</h1>
      <p className="pc-auth-copy">
        Verify <strong>{user.email}</strong> before opening your PayChase dashboard.
      </p>

      <div className="pc-auth-mail-symbol">✉</div>

      {error && <p className="pc-auth-error" role="alert">{error}</p>}
      {notice && <p className="pc-auth-notice" role="status">{notice}</p>}

      <div className="pc-auth-actions">
        <button className="pc-auth-primary" type="button" onClick={handleRefresh} disabled={busy}>
          I have verified my email
        </button>
        <button className="pc-auth-secondary" type="button" onClick={handleResend} disabled={busy}>
          Resend verification email
        </button>
        <button className="pc-auth-logout" type="button" onClick={handleLogout} disabled={busy}>
          Log out
        </button>
      </div>
    </AuthShell>
  );
}
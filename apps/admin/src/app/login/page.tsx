'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { API_BASE_URL, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';

export default function LoginPage() {
  const { isAuthenticated, isReady, signIn } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tokenMode, setTokenMode] = useState(false);
  const [accessToken, setAccessToken] = useState('');
  const [organizationId, setOrganizationId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (isReady && isAuthenticated) {
      router.replace('/');
    }
  }, [isAuthenticated, isReady, router]);

  async function handleStandardSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setInfo(
      'Cognito hosted sign-in integration is pending configuration. Use "Connect with Access Token" below to authenticate against the live API.',
    );
    setTokenMode(true);
  }

  async function handleTokenSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setInfo(null);

    if (!accessToken.trim()) {
      setError('Please enter a valid JWT access token.');
      return;
    }

    setSubmitting(true);
    try {
      await signIn(accessToken, organizationId);
      router.replace('/');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to verify access token.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-shell">
      <section className="login-hero">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="brand-mark">P</div>
          <div>
            <div className="brand-name">POS Admin</div>
            <div className="brand-sub">Multi-Outlet Restaurant Platform</div>
          </div>
        </div>

        <div>
          <h1 className="login-hero-title">Run every outlet from one calm, reliable workspace.</h1>
          <p className="login-hero-copy">
            Manage restaurant organizations, outlet locations, staff onboarding, and role-based
            permissions backed by strict tenant isolation and audit logging.
          </p>
        </div>

        <div style={{ fontSize: 12, color: 'var(--sidebar-muted)' }}>
          API Target: <span className="mono">{API_BASE_URL}</span>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <h2 className="page-title" style={{ fontSize: 22 }}>
            Sign in
          </h2>
          <p className="page-subtitle" style={{ marginBottom: 22 }}>
            Access your restaurant administration console.
          </p>

          {error ? (
            <div className="banner banner-error" role="alert">
              <span>{error}</span>
            </div>
          ) : null}

          {info ? (
            <div className="banner banner-info" role="status">
              <span>{info}</span>
            </div>
          ) : null}

          {!tokenMode ? (
            <form onSubmit={handleStandardSubmit} style={{ display: 'grid', gap: 14 }}>
              <div className="field">
                <label className="label" htmlFor="login-email">
                  Work Email
                </label>
                <input
                  id="login-email"
                  className="input"
                  type="email"
                  autoComplete="email"
                  placeholder="owner@restaurant.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label className="label" htmlFor="login-password">
                  Password
                </label>
                <input
                  id="login-password"
                  className="input"
                  type="password"
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              <button type="submit" className="btn btn-primary" style={{ marginTop: 4 }}>
                Continue
              </button>
            </form>
          ) : (
            <form onSubmit={handleTokenSubmit} style={{ display: 'grid', gap: 14 }}>
              <div className="field">
                <label className="label" htmlFor="login-token">
                  Bearer Access Token (JWT)
                </label>
                <textarea
                  id="login-token"
                  className="textarea mono"
                  rows={4}
                  placeholder="eyJhbGciOi..."
                  value={accessToken}
                  onChange={(e) => setAccessToken(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label className="label" htmlFor="login-org">
                  Organization ID (UUID)
                </label>
                <input
                  id="login-org"
                  className="input mono"
                  type="text"
                  placeholder="00000000-0000-0000-0000-000000000000"
                  value={organizationId}
                  onChange={(e) => setOrganizationId(e.target.value)}
                />
              </div>

              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Verifying…' : 'Sign in with Token'}
              </button>
            </form>
          )}

          <div className="divider-line" />

          <button
            type="button"
            className="btn btn-secondary"
            style={{ width: '100%' }}
            onClick={() => {
              setError(null);
              setInfo(null);
              setTokenMode((current) => !current);
            }}
          >
            {tokenMode ? 'Back to Email & Password' : 'Connect with Access Token'}
          </button>
        </div>
      </section>
    </div>
  );
}

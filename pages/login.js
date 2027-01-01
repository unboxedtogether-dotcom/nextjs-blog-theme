import { track } from '../utils/analytics.mjs';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { login } from '@netlify/identity';
import AuthShell from '../components/auth/AuthShell';
import FormMessage from '../components/auth/FormMessage';
import SEO from '../components/SEO';
import { useAuth } from '../components/auth/auth-context';
import { friendlyAuthError, isBadLoginError, isUnconfirmedError, safeReturnPath } from '../utils/auth-errors';
import { challengeSignupHref, isChallengeReturn } from '../utils/barcode-challenge/intent';
import { joinHref } from '../utils/membership-prompt';

export default function Login() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [form, setForm] = useState({ email: '', password: '' });
  const [status, setStatus] = useState({ busy: false, error: '' });
  const destination = safeReturnPath(router.query.next);

  useEffect(() => { if (!loading && user) router.replace(destination); }, [loading, user, destination, router]);
  // Browsers block sign-in cookies when the site is shown inside another
  // site's frame (such as an embedded preview), so signing in there loops.
  const [embedded, setEmbedded] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => { try { setEmbedded(window.self !== window.top); } catch { setEmbedded(true); } }, 0);
    return () => clearTimeout(timer);
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    setStatus({ busy: true, error: '' });
    try {
      await login(form.email.trim(), form.password);
      track('login');
      window.location.assign(destination);
    } catch (error) {
      setStatus({ busy: false, error: friendlyAuthError(error), help: isUnconfirmedError(error) ? 'verify' : isBadLoginError(error) ? 'password' : '' });
    }
  };

  return (
    <>
      <SEO title="Log in | Unboxed Together" description="Log in to your Unboxed Together member account." path="/login" />
      <AuthShell eyebrow="Member access" title="Welcome back" intro="Pick up where you left off with the additive library and your own starting point." footer={<p>New here? <Link href={isChallengeReturn(destination)?challengeSignupHref:joinHref(destination)}>Join free</Link></p>}>
        {embedded && <p className="form-message" role="alert">This page is open inside another window, where your browser blocks sign-in. <a href={typeof window === 'undefined' ? '/login' : window.location.href} target="_blank" rel="noopener noreferrer">Open Unboxed Together in a new tab</a> to log in.</p>}
        <form className="auth-form" onSubmit={submit}>
          <FormMessage error={status.error} success={router.query.expired && !status.error ? 'Your session has ended. Please log in again to continue.' : ''} />
          {status.help === 'password' && <p className="field-help"><Link href="/forgot-password">Reset your password</Link> · <Link href="/resend-verification">Resend verification email</Link></p>}
          {status.help === 'verify' && <p className="field-help"><Link href="/resend-verification">Request a new verification link</Link></p>}
          <label htmlFor="email">Email address</label>
          <input id="email" type="email" required autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <div className="label-line"><label htmlFor="password">Password</label><Link href="/forgot-password">Forgotten password?</Link></div>
          <input id="password" type="password" required autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <button className="member-button" type="submit" disabled={status.busy}>{status.busy ? 'Logging in…' : 'Log in'}</button>
        </form>
      </AuthShell>
    </>
  );
}

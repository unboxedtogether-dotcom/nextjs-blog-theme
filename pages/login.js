import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { login, signup } from '@netlify/identity';
import AuthShell from '../components/auth/AuthShell';
import FormMessage from '../components/auth/FormMessage';
import SEO from '../components/SEO';
import { useAuth } from '../components/auth/AuthProvider';
import { educationReturnPath, friendlyAuthError, isAlreadyRegisteredError, isUnconfirmedError, safeReturnPath } from '../utils/auth-errors';
import { joinHref,rememberReturnPath } from '../utils/membership-prompt';

export default function Login() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [form, setForm] = useState({ email: '', password: '' });
  const [status, setStatus] = useState({ loading: false, error: '', success: '', unconfirmed: false });
  const destination = safeReturnPath(router.query.next);
  const productDestination=educationReturnPath(destination);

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
    setStatus({ loading: true, error: '', success: '', unconfirmed: false });
    try {
      await login(form.email.trim(), form.password);
      window.location.assign(destination);
    } catch (error) {
      setStatus({ loading: false, error: friendlyAuthError(error), success: '', unconfirmed: isUnconfirmedError(error) });
    }
  };

  // Signing up again with the same details asks Identity for a fresh
  // confirmation link. Identity silently skips it within 15 minutes of the
  // last one, so the message does not promise a new email.
  const resendConfirmation = async () => {
    setStatus({ loading: true, error: '', success: '', unconfirmed: true });
    try {
      if (productDestination) rememberReturnPath(productDestination);
      const again = await signup(form.email.trim(), form.password, productDestination ? {education_return:productDestination} : undefined);
      if (again.emailVerified) {
        window.location.assign(destination);
        return;
      }
      setStatus({ loading: false, error: '', success: 'If your account still needs confirming, a new link is on its way to your inbox. Only one email can be sent every 15 minutes, so please also check for the earlier one (including your spam or junk folder).', unconfirmed: true });
    } catch (error) {
      if (isAlreadyRegisteredError(error)) return setStatus({ loading: false, error: '', success: 'Your email is already confirmed. Please log in.', unconfirmed: false });
      setStatus({ loading: false, error: friendlyAuthError(error), success: '', unconfirmed: true });
    }
  };

  return (
    <>
      <SEO title="Log in | Unboxed Together" description="Log in to your Unboxed Together member account." path="/login" />
      <AuthShell eyebrow="Member access" title="Welcome back" intro="Pick up where you left off with the additive library and your own starting point." footer={<p>New here? <Link href={productDestination?joinHref(productDestination):'/signup'}>Join free</Link></p>}>
        {embedded && <p className="form-message" role="alert">This page is open inside another window, where your browser blocks sign-in. <a href={typeof window === 'undefined' ? '/login' : window.location.href} target="_blank" rel="noopener noreferrer">Open Unboxed Together in a new tab</a> to log in.</p>}
        <form className="auth-form" onSubmit={submit}>
          <FormMessage error={status.error} success={status.success || (router.query.expired && !status.error ? 'Your session has ended. Please log in again to continue.' : '')} />
          {status.unconfirmed && <button className="member-button secondary" type="button" onClick={resendConfirmation} disabled={status.loading || !form.email || !form.password}>Send me a new confirmation link</button>}
          <label htmlFor="email">Email address</label>
          <input id="email" type="email" required autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <div className="label-line"><label htmlFor="password">Password</label><Link href="/forgot-password">Forgotten password?</Link></div>
          <input id="password" type="password" required autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <button className="member-button" type="submit" disabled={status.loading}>{status.loading ? 'Logging in…' : 'Log in'}</button>
        </form>
      </AuthShell>
    </>
  );
}

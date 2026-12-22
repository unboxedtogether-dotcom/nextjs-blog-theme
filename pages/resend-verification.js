import { useState } from 'react';
import Link from 'next/link';
import { login, signup } from '@netlify/identity';
import AuthShell from '../components/auth/AuthShell';
import FormMessage from '../components/auth/FormMessage';
import SEO from '../components/SEO';
import { friendlyAuthError, isBadLoginError, isAlreadyRegisteredError, isUnconfirmedError } from '../utils/auth-errors';

export default function ResendVerification() {
  const [form, setForm] = useState({ email: '', password: '' });
  const [status, setStatus] = useState({ busy: false, error: '', success: '' });

  const submit = async (event) => {
    event.preventDefault();
    const email = form.email.trim();
    setStatus({ busy: true, error: '', success: '' });
    try {
      try {
        await login(email, form.password);
      } catch (error) {
        if (!isUnconfirmedError(error)) throw error;

        const account = await signup(email, form.password);
        if (!account.emailVerified) {
          setStatus({ busy: false, error: '', success: 'Request received. A new confirmation email may not be sent if you’ve reached the resend limit. Check your inbox and spam or junk folder for an earlier link.' });
          return;
        }
      }
      window.location.assign('/members');
    } catch (error) {
      if (isAlreadyRegisteredError(error)) {
        setStatus({ busy: false, error: '', success: 'Your email is already confirmed. Please log in.' });
      } else {
        setStatus({ busy: false, error: friendlyAuthError(error), success: '', badLogin: isBadLoginError(error) });
      }
    }
  };

  return (
    <>
      <SEO title="Resend verification email | Unboxed Together" description="Request a new email verification link for your account." path="/resend-verification" />
      <AuthShell eyebrow="Account help" title="Verify your email" intro="Enter the email and password you signed up with to request a new verification link." footer={<p><Link href="/login">Return to log in</Link></p>}>
        <form className="auth-form" onSubmit={submit}>
          <FormMessage error={status.error} success={status.success} />
          {status.badLogin && <p className="field-help"><Link href="/forgot-password">Reset your password</Link></p>}
          <label htmlFor="email">Email address</label>
          <input id="email" type="email" required autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          <label htmlFor="password">Password</label>
          <input id="password" type="password" required autoComplete="current-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
          <button className="member-button" type="submit" disabled={status.busy}>{status.busy ? 'Requesting…' : 'Resend verification email'}</button>
        </form>
      </AuthShell>
    </>
  );
}

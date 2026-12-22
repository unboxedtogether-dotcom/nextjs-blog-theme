import { track } from '../../utils/analytics.mjs';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { acceptInvite, handleAuthCallback } from '@netlify/identity';
import AuthShell from '../../components/auth/AuthShell';
import FormMessage from '../../components/auth/FormMessage';
import SEO from '../../components/SEO';
import { educationReturnPath,friendlyAuthError } from '../../utils/auth-errors';
import { readReturnPath } from '../../utils/membership-prompt';
import { CHALLENGE_JOIN_PATH, hasChallengeIntent } from '../../utils/barcode-challenge/intent';

// Every Identity email link lands here. Signed-in members then go to
// /members, which opens the welcome form only if it is still unfinished.
export default function ConfirmAuth() {
  const router = useRouter();
  const [error, setError] = useState('');
  const [inviteToken, setInviteToken] = useState('');
  useEffect(() => {
    handleAuthCallback().then((result) => {
      if (!result) return router.replace('/login');
      if (result.type === 'recovery') return router.replace('/reset-password');
      if (result.type === 'invite') return setInviteToken(result.token);
      if (result.type === 'oauth') track('login');
      if (result.type === 'confirmation') {
        track('email_verified');
        track('sign_up');
        track('membership_started');
      }
      const product=result.type==='confirmation' && (educationReturnPath(result.user?.userMetadata?.education_return) || educationReturnPath(readReturnPath()));
      if (product) return router.replace(product);
      // Someone who asked to join the Barcode Challenge goes straight back to it.
      if (hasChallengeIntent() || (result.type === 'confirmation' && result.user?.userMetadata?.join_intent === 'barcode-challenge')) return router.replace(CHALLENGE_JOIN_PATH);
      return router.replace('/members');
    }).catch((callbackError) => {
      // Confirmation links work once and expire. Most failures mean the link
      // was already used or is out of date, so point people to the way back in.
      const isConfirmation = /confirmation_token=/.test(window.location.hash);
      setError(isConfirmation && [401, 404, 422].includes(callbackError?.status)
        ? 'This confirmation link has expired or has already been used. If you have already confirmed, just log in. Otherwise log in with your email and password and choose "Send me a new confirmation link".'
        : friendlyAuthError(callbackError));
    });
  }, [router]);

  if (inviteToken) return <AcceptInvite token={inviteToken} />;
  return <><SEO title="Confirming your account | Unboxed Together" description="Securely confirming your Unboxed Together account." path="/auth/confirm" noindex /><AuthShell eyebrow="Nearly there" title="Confirming your account" intro="This usually takes only a moment."><FormMessage error={error} />{error && <p className="field-help"><Link href="/login">Go to log in</Link> · <Link href="/signup">Create an account</Link></p>}{!error && <div className="auth-loading" role="status">Checking your secure link…</div>}</AuthShell></>;
}

function AcceptInvite({ token }) {
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [status, setStatus] = useState({ loading: false, error: '' });
  const submit = async (event) => {
    event.preventDefault();
    if (form.password !== form.confirm) return setStatus({ loading: false, error: 'The passwords do not match.' });
    setStatus({ loading: true, error: '' });
    try {
      await acceptInvite(token, form.password);
      window.location.replace('/members');
    } catch (inviteError) {
      setStatus({ loading: false, error: friendlyAuthError(inviteError) });
    }
  };
  return (
    <>
      <SEO title="Accept your invitation | Unboxed Together" description="Choose a password to finish setting up your Unboxed Together account." path="/auth/confirm" noindex />
      <AuthShell eyebrow="You're invited" title="Choose your password" intro="Set a password to finish creating your free Unboxed Together account.">
        <form className="auth-form" onSubmit={submit}>
          <FormMessage error={status.error} />
          <label htmlFor="password">Choose a password</label>
          <input id="password" type="password" minLength="8" required autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <label htmlFor="confirm">Confirm password</label>
          <input id="confirm" type="password" minLength="8" required autoComplete="new-password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />
          <button className="member-button" type="submit" disabled={status.loading}>{status.loading ? 'Setting up…' : 'Create my account'}</button>
        </form>
      </AuthShell>
    </>
  );
}

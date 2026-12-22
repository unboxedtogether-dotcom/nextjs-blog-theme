import { track } from '../../utils/analytics.mjs';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { acceptInvite, handleAuthCallback } from '@netlify/identity';
import AuthShell from '../../components/auth/AuthShell';
import FormMessage from '../../components/auth/FormMessage';
import SEO from '../../components/SEO';
import { educationReturnPath,friendlyAuthError,isUsedLinkError } from '../../utils/auth-errors';
import { readReturnPath } from '../../utils/membership-prompt';
import { CHALLENGE_JOIN_PATH, hasChallengeIntent } from '../../utils/barcode-challenge/intent';

const loginLink = ['/login', 'Log in'];
const linkHelp = {
  confirmation: {
    refused: 'This verification link has expired or has already been used. If you have already verified your email, just log in. Otherwise, request a new link.',
    links: [loginLink, ['/resend-verification', 'Request a new verification link']],
  },
  recovery: {
    refused: 'This password reset link has expired or has already been used. Please request a new one and use the link in the most recent email.',
    links: [['/forgot-password', 'Request a new reset link'], loginLink],
  },
  email_change: { failed: 'We could not confirm your new email address. Please log in first, then open the link again.', links: [loginLink] },
  access: { failed: 'We could not finish signing you in. Please try again.', links: [loginLink] },
};

// Every Identity email link lands here. Signed-in members then go to
// /members, which opens the welcome form only if it is still unfinished.
export default function ConfirmAuth() {
  const router = useRouter();
  const [error, setError] = useState(null);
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
      // Email links work once and expire. Most failures mean the link was
      // already used or is out of date, so point people to the way back in.
      const kind = /(confirmation|recovery|email_change|access)_token=/.exec(window.location.hash)?.[1];
      setError({ ...linkHelp[kind], message: linkHelp[kind]?.refused && isUsedLinkError(callbackError) ? linkHelp[kind].refused : kind === 'access' || kind === 'email_change' ? linkHelp[kind].failed : friendlyAuthError(callbackError) });
    });
  }, [router]);

  if (inviteToken) return <AcceptInvite token={inviteToken} />;
  return <><SEO title="Confirming your account | Unboxed Together" description="Securely confirming your Unboxed Together account." path="/auth/confirm" noindex /><AuthShell eyebrow="Nearly there" title="Confirming your account" intro="This usually takes only a moment."><FormMessage error={error?.message} />{error && <p className="field-help">{(error.links || [loginLink]).map(([href, label], index) => <span key={href}>{index > 0 && ' · '}<Link href={href}>{label}</Link></span>)}</p>}{!error && <div className="auth-loading" role="status">Checking your secure link…</div>}</AuthShell></>;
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
      setStatus({ loading: false, error: isUsedLinkError(inviteError) && inviteError?.cause?.status !== 422 ? 'This invitation link has expired or has already been used. Please log in if you already have an account, or contact support@unboxedtogether.com for a new invitation.' : friendlyAuthError(inviteError) });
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
